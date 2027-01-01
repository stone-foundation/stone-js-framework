import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { defineConfig, defineStoneApp, IBlueprint, Logger } from '@stone-js/core'
import { ForbiddenError, httpCoreBlueprint, jsonHttpResponse, NotFoundError } from '@stone-js/http-core'

/**
 * What an anonymous caller of the MCP endpoint can do, and learn, with nothing configured.
 *
 * Measured on a real application, sent real requests through the full kernel and the real router.
 * The endpoint is public until an application guards it, so its defaults are the whole of what a
 * stranger is given: the text of a failure, the size of a request, the page it may be called from.
 */

let ran = 0

const Routes = defineRoutes([
  [() => { ran += 1; throw new Error('connection to 10.0.0.5:5432 refused (user=app password=hunter2)') },
    { path: '/boom', method: 'POST', name: 'boom', mcp: { name: 'boom', description: 'Always fails inside.' } }],
  [() => { ran += 1; throw new ForbiddenError('You may not do this.') },
    { path: '/forbidden', method: 'POST', name: 'forbidden', mcp: { name: 'forbidden', description: 'Always refused.' } }],
  [() => { ran += 1; throw new NotFoundError('There is no such note.') },
    { path: '/missing', method: 'POST', name: 'missing', mcp: { name: 'missing', description: 'Never found.' } }],
  [() => { ran += 1; throw Object.assign(new Error('The title must have at least 3 characters.'), { statusCode: 422 }) },
    { path: '/invalid', method: 'POST', name: 'invalid', mcp: { name: 'invalid', description: 'A refusal that declares its own client status.' } }],
  [() => { ran += 1; throw Object.assign(new Error('the primary database is down at 10.0.0.9'), { statusCode: 503 }) },
    { path: '/down', method: 'POST', name: 'down', mcp: { name: 'down', description: 'A server fault that names its status.' } }],
  [() => { ran += 1; return jsonHttpResponse({ fine: true }, 200) },
    { path: '/ok', method: 'POST', name: 'ok', mcp: { name: 'ok', description: 'Fine.' } }]
])

const boot = async (mcp: Record<string, unknown> = {}): Promise<(body: unknown, headers?: Record<string, string>, host?: string) => Promise<any>> => {
  const Application = defineStoneApp({ name: 'McpSafeDefaults' }, [httpCoreBlueprint, routerBlueprint, mcpBlueprint])
  const Configuration = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.mcp', mcp) })
  const app = await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })

  // `host` is the host the request was made to, which the adapter reads from `Host` into the URL.
  return async (body, headers = {}, host = 'localhost') => await app.send(makeIncomingHttpEvent({
    method: 'POST', url: `http://${host}/mcp`, body: body as any, headers: { 'content-type': 'application/json', ...headers }
  }))
}

const call = (name: string, id: number = 1): Record<string, unknown> => ({
  jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: {} }
})

const textOf = (response: any): string => String(response.json().result.content[0].text)

beforeEach(() => { ran = 0 })

describe('a failing tool does not tell the caller what is inside', () => {
  // The logger is the application's own, created when it boots: watched once the application is up.
  afterEach(() => { vi.restoreAllMocks() })

  it('answers a generic text for a failure nobody planned, and keeps the detail in the log', async () => {
    const send = await boot()
    const warn = vi.spyOn(Logger.getInstance(), 'warn').mockImplementation(() => {})

    const response = await send(call('boom'))

    expect(response.json().result.isError).toBe(true)
    expect(textOf(response)).not.toContain('hunter2')
    expect(textOf(response)).not.toContain('10.0.0.5')
    expect(response.content).not.toContain('hunter2')
    // The operator still has it: the reason is on the record, with the tool it belongs to.
    expect(warn).toHaveBeenCalledWith(
      '[@stone-js/mcp] a tool call failed',
      expect.objectContaining({ tool: 'boom', reason: 'connection to 10.0.0.5:5432 refused (user=app password=hunter2)' })
    )
  })

  it('answers a generic text for a server fault, even when the error names its status', async () => {
    const send = await boot()

    const response = await send(call('down'))

    expect(response.json().result.isError).toBe(true)
    expect(textOf(response)).not.toContain('10.0.0.9')
  })

  it('still says why a request was refused, so an agent can explain it and try something else', async () => {
    // These are errors the route chose to show a client: they carry a 4xx status, which is exactly
    // what the HTTP endpoint of the same route would have answered with their message.
    const send = await boot()

    const forbidden = await send(call('forbidden'))
    const missing = await send(call('missing'))

    expect(forbidden.json().result.isError).toBe(true)
    expect(textOf(forbidden)).toBe('You may not do this.')
    expect(textOf(missing)).toBe('There is no such note.')
  })

  it('shows the words of an error that declares a client status, whatever its class', async () => {
    // The rule is the status, not the class: an application error that says `statusCode: 422` is a
    // refusal written for a client, and an agent needs its words to fix the call.
    const send = await boot()

    const response = await send(call('invalid'))

    expect(response.json().result.isError).toBe(true)
    expect(textOf(response)).toBe('The title must have at least 3 characters.')
  })

  it('answers a generic text for a protocol-level failure that is not a protocol error', async () => {
    // A `filter` that throws is the application failing while listing tools. Its message is not
    // meant for the caller either.
    const send = await boot({ filter: () => { throw new Error('filter cannot reach the flag store at 10.0.0.7') } })

    const response = await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })

    expect(response.json().error).toMatchObject({ code: -32603 })
    expect(response.content).not.toContain('10.0.0.7')
  })

  it('keeps the words of a protocol error, which are written for the caller', async () => {
    const send = await boot()

    const response = await send({ jsonrpc: '2.0', id: 1, method: 'tools/destroy' })

    expect(response.json().error).toMatchObject({ code: -32601 })
    expect(response.json().error.message).toContain('Unknown method: tools/destroy')
  })
})

describe('one request cannot hold an unbounded batch', () => {
  const batch = (size: number): unknown[] => Array.from({ length: size }, (_, index) => call('ok', index + 1))

  it('answers a batch of the default size, 100 messages', async () => {
    const send = await boot()

    const response = await send(batch(100))

    expect(response.statusCode ?? 200).toBe(200)
    expect(response.json()).toHaveLength(100)
    expect(ran).toBe(100)
  })

  it('refuses a batch of 101 without running a single tool', async () => {
    const send = await boot()

    const response = await send(batch(101))

    expect(response.statusCode).toBe(413)
    expect(response.json().error).toMatchObject({ code: -32600 })
    expect(response.json().error.message).toContain('stone.mcp.maxBatch')
    expect(ran).toBe(0)
  })

  it('takes the limit the application sets, in both directions', async () => {
    const small = await boot({ maxBatch: 2 })
    const large = await boot({ maxBatch: 500 })

    expect((await small(batch(3))).statusCode).toBe(413)
    expect((await small(batch(2))).json()).toHaveLength(2)
    expect((await large(batch(300))).json()).toHaveLength(300)
  })

  it('lets an application that wants no limit say so, and one that wants no batch say so', async () => {
    const open = await boot({ maxBatch: Infinity })
    const none = await boot({ maxBatch: 0 })

    expect((await open(batch(150))).json()).toHaveLength(150)
    expect((await none(batch(1))).statusCode).toBe(413)
    expect((await none(call('ok'))).json().result.isError).toBeUndefined()
  })

  it('falls back to the default when the limit is not a number it can use', async () => {
    const send = await boot({ maxBatch: 'many' })

    expect((await send(batch(101))).statusCode).toBe(413)
    expect((await send(batch(100))).json()).toHaveLength(100)
  })
})

describe('a page on another origin cannot call the endpoint', () => {
  const ping = { jsonrpc: '2.0', id: 1, method: 'ping' }

  it('refuses a request that names an origin nobody allowed, with 403 and no work done', async () => {
    const send = await boot()

    const response = await send(call('ok'), { origin: 'https://evil.example' })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.message).toContain('stone.mcp.allowedOrigins')
    expect(ran).toBe(0)
  })

  it('does not touch a client that sends no origin, which is every agent and SDK', async () => {
    const send = await boot()

    const response = await send(call('ok'))

    expect(response.statusCode ?? 200).toBe(200)
    expect(response.json().result.isError).toBeUndefined()
    expect(ran).toBe(1)
  })

  it('lets an origin the application listed through, and only that one', async () => {
    const send = await boot({ allowedOrigins: ['https://app.example', 'https://admin.example/'] })

    expect((await send(ping, { origin: 'https://app.example' })).statusCode ?? 200).toBe(200)
    expect((await send(ping, { origin: 'https://ADMIN.example' })).statusCode ?? 200).toBe(200)
    expect((await send(ping, { origin: 'https://app.example.evil.test' })).statusCode).toBe(403)
    expect((await send(ping, { origin: 'http://app.example' })).statusCode).toBe(403)
  })

  it('compares a very long run of slashes after an origin as fast as a short one', async () => {
    const send = await boot({ allowedOrigins: 'https://app.example' })
    const startedAt = Date.now()

    const response = await send(ping, { origin: `https://app.example${'/'.repeat(200_000)}x` })

    expect(response.statusCode).toBe(403)
    expect(Date.now() - startedAt).toBeLessThan(1000)
  })

  it('accepts one origin written as a string', async () => {
    const send = await boot({ allowedOrigins: 'https://app.example' })

    expect((await send(ping, { origin: 'https://app.example' })).statusCode ?? 200).toBe(200)
    expect((await send(ping, { origin: 'https://other.example' })).statusCode).toBe(403)
  })

  it('refuses the opaque origin a sandboxed page sends, unless it is listed', async () => {
    const closed = await boot()
    const listed = await boot({ allowedOrigins: ['null'] })

    expect((await closed(ping, { origin: 'null' })).statusCode).toBe(403)
    expect((await listed(ping, { origin: 'null' })).statusCode ?? 200).toBe(200)
  })

  it('accepts a page of the same site, whose origin is the host the request was made to', async () => {
    // A page served by this very application calls its own /mcp: the browser sends an `Origin` equal
    // to the host it asked, which is the same origin and needs no list.
    const send = await boot()

    expect((await send(ping, { origin: 'http://localhost' })).statusCode ?? 200).toBe(200)
    expect((await send(ping, { origin: 'https://api.example:8443' }, 'api.example:8443')).statusCode ?? 200).toBe(200)
    expect((await send(call('ok'), { origin: 'https://API.example' }, 'api.example')).json().result.isError).toBeUndefined()
    expect(ran).toBe(1)
  })

  it('does not take another site, another port or a look-alike host for the same site', async () => {
    const send = await boot()

    expect((await send(ping, { origin: 'https://evil.example' }, 'api.example')).statusCode).toBe(403)
    expect((await send(ping, { origin: 'https://api.example:9000' }, 'api.example')).statusCode).toBe(403)
    expect((await send(ping, { origin: 'https://api.example.evil.test' }, 'api.example')).statusCode).toBe(403)
    expect((await send(ping, { origin: 'https://evil.example/api.example' }, 'api.example')).statusCode).toBe(403)
    expect((await send(ping, { origin: 'null' }, 'api.example')).statusCode).toBe(403)
    expect((await send(ping, { origin: 'not an origin' }, 'api.example')).statusCode).toBe(403)
    expect(ran).toBe(0)
  })

  it('lets an application that serves every origin say so', async () => {
    const send = await boot({ allowedOrigins: '*' })

    expect((await send(ping, { origin: 'https://anything.example' })).statusCode ?? 200).toBe(200)
  })
})

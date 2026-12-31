import { readFileSync } from 'node:fs'
import { request as httpRequest, Server } from 'node:http'
import { cloneValue, deepMerge } from '@stone-js/config'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { StoneFactory, stoneBlueprint, ILogger } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '../../src/options/NodeHttpAdapterBlueprint'

/**
 * One request body contract for every HTTP adapter, here on a real Node server and real requests.
 *
 * The cases are the file every adapter reads (`@stone-js/http-core/tests/support/bodyContract.json`):
 * the same bytes, with the same Content-Type, must give the handler the same `body`, or the same
 * status. A body that reads differently on two platforms is a handler that works on one and not on the
 * other, which is the thing a framework that runs anywhere cannot have.
 */
interface Case {
  name: string
  contentType: string | null
  body?: string
  bodyBase64?: string
  limit?: string
  expect: { body?: unknown, bytes?: number[], status?: number, plainObject?: boolean }
}

const { cases }: { cases: Case[] } = JSON.parse(
  readFileSync(new URL('../../../stone-js-http-core/tests/support/bodyContract.json', import.meta.url), 'utf8')
)

const opened: Server[] = []

/** Boot the adapter on an ephemeral port, with a handler that says what it received. */
async function boot (limit?: string): Promise<Server> {
  const quiet = { info: () => {}, debug: () => {}, warn: () => {}, trace: () => {}, error: () => {} } as unknown as ILogger
  const adapter = cloneValue(nodeHttpAdapterBlueprint)
  adapter.stone.adapters[0] = deepMerge(adapter.stone.adapters[0], { url: 'http://127.0.0.1:0', current: true }) as any
  const overrides = { stone: { logger: { resolver: () => quiet }, http: limit === undefined ? {} : { body: { limit } } } }
  const factory = StoneFactory.create<IncomingHttpEvent, OutgoingHttpResponse>({ modules: [stoneBlueprint, adapter, overrides] })

  const listeners = (event: string): Function[] => process.listeners(event as 'SIGINT')
  const events = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection']
  const before = events.map((event) => [event, listeners(event)] as const)

  try {
    const server = await factory.handle<Server>(async (event: IncomingHttpEvent) => {
      const body: any = event.body
      if (body instanceof Uint8Array) { return { bytes: Array.from(body) } }
      const plain = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.getPrototypeOf(body) === Object.prototype
      return { body, plain }
    })
    opened.push(server)
    return server
  } finally {
    before.forEach(([event, known]) => listeners(event).filter((l) => !known.includes(l)).forEach((l) => process.off(event as 'SIGINT', l as () => void)))
  }
}

/** One real POST. */
async function post (server: Server, contentType: string | null, payload: Buffer): Promise<{ status: number, json: any }> {
  const port = (server.address() as { port: number }).port
  const headers: Record<string, string> = { 'content-length': String(payload.length) }
  if (contentType !== null) { headers['content-type'] = contentType }

  return await new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/', headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf-8')
        resolve({ status: res.statusCode ?? 0, json: text.length > 0 && text.startsWith('{') ? JSON.parse(text) : text })
      })
    })
    req.on('error', (error: NodeJS.ErrnoException) => { if (error.code !== 'EPIPE' && error.code !== 'ECONNRESET') { reject(error) } })
    req.end(payload)
  })
}

afterAll(async () => {
  await Promise.all(opened.map(async (server) => await new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()) })))
})

describe('the request body contract, on a Node server', () => {
  it.each(cases)('$name', async (c) => {
    const server = await boot(c.limit)
    const payload = c.bodyBase64 !== undefined ? Buffer.from(c.bodyBase64, 'base64') : Buffer.from(c.body ?? '', 'utf8')

    const reply = await post(server, c.contentType, payload)

    if (c.expect.status !== undefined) {
      expect(reply.status).toBe(c.expect.status)
      return
    }

    expect(reply.status).toBe(200)
    if (c.expect.bytes !== undefined) {
      expect(reply.json.bytes).toEqual(c.expect.bytes)
    } else {
      expect(reply.json.body).toEqual(c.expect.body)
    }
    if (c.expect.plainObject === true) { expect(reply.json.plain).toBe(true) }
  })
})

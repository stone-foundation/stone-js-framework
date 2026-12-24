// @vitest-environment node
import net, { AddressInfo } from 'node:net'
import { Server } from 'node:http'
import { Logger, StoneFactory } from '@stone-js/core'
import { discoverAppModules } from '@stone-js/testing'

/**
 * Errors raised at the ADAPTER, before the kernel is reached, in an application that mixes
 * `@UseReact()` and controllers.
 *
 * `createTestApp()` swaps the adapter for an in-memory one, so it can never see these: a body that
 * is not JSON is refused by the Node adapter's own middleware, and the answer comes from the adapter
 * error handler that `@UseReact()` registers. So this suite boots the same fixture application
 * (`tests/fixtures/mixed-app`) on a REAL `node:http` server and talks to it with raw sockets, which
 * is also the only way to send what a well-behaved client library never would.
 *
 * The rule under test is the one the kernel applies to its own errors: a client that asked for JSON
 * gets JSON, a client that asked for a page gets the error page, and the status is the same either way.
 */

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
const JSON_TYPE = 'application/json'

interface Reply {
  status: number
  headers: Record<string, string>
  body: string
}

interface Ask {
  method?: string
  path?: string
  accept?: string
  contentType?: string
  headers?: Record<string, string>
  body?: string
}

/** Decode a chunked body: the Node adapter streams nothing here, but a chunked reply must still read. */
function decodeChunked (body: string): string {
  let out = ''
  let rest = body
  for (;;) {
    const end = rest.indexOf('\r\n')
    const size = end < 0 ? NaN : parseInt(rest.slice(0, end), 16)
    if (!Number.isFinite(size) || size === 0) { return out }
    out += rest.slice(end + 2, end + 2 + size)
    rest = rest.slice(end + 2 + size + 2)
  }
}

/** Send one raw HTTP/1.1 request and read the whole reply. */
async function send (port: number, { method = 'POST', path = '/tasks', accept, contentType, headers = {}, body = '' }: Ask = {}): Promise<Reply> {
  const lines = [
    `${method} ${path} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    ...(accept !== undefined ? [`Accept: ${accept}`] : []),
    ...(contentType !== undefined ? [`Content-Type: ${contentType}`] : []),
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    ...(body !== '' ? [`Content-Length: ${Buffer.byteLength(body)}`] : []),
    'Connection: close'
  ]
  const text = `${lines.join('\r\n')}\r\n\r\n${body}`

  const raw = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []
    const socket = net.connect(port, '127.0.0.1')
    socket.on('connect', () => socket.write(text))
    socket.on('data', (chunk) => chunks.push(chunk))
    // A server may answer and reset while we are still sending a large body: what it said still counts.
    socket.on('error', () => resolve(Buffer.concat(chunks).toString('utf8')))
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')))
    socket.setTimeout(5000, () => { socket.destroy(); reject(new Error('the server did not answer')) })
  })

  const [head, ...rest] = raw.split('\r\n\r\n')
  const [statusLine, ...headerLines] = head.split('\r\n')
  const parsed = Object.fromEntries(headerLines.map((line) => {
    const colon = line.indexOf(':')
    return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()]
  }))
  const payload = rest.join('\r\n\r\n')

  return {
    status: Number(statusLine.split(' ')[1]),
    headers: parsed,
    body: parsed['transfer-encoding'] === 'chunked' ? decodeChunked(payload) : payload
  }
}

/** Put an environment variable back as it was: assigning `undefined` would leave the text "undefined". */
function restoreEnv (name: 'PORT' | 'HOST', value: string | undefined): void {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, name)
  } else {
    process.env[name] = value
  }
}

describe('errors raised at the adapter, in a mixed application (@UseReact() and controllers)', () => {
  let server: Server
  let port: number
  let signalListeners: Record<string, NodeJS.SignalsListener[]>
  let previousEnv: { PORT?: string, HOST?: string }

  const ask = async (options: Ask = {}): Promise<Reply> => await send(port, options)

  beforeAll(async () => {
    previousEnv = { PORT: process.env.PORT, HOST: process.env.HOST }
    // The adapter listens where the platform says: port 0 is "any free port", on the loopback only.
    process.env.PORT = '0'
    process.env.HOST = '127.0.0.1'
    signalListeners = { SIGINT: process.listeners('SIGINT'), SIGTERM: process.listeners('SIGTERM') }

    const modules = await discoverAppModules({ appDir: 'tests/fixtures/mixed-app' })
    server = await StoneFactory.create({ modules }).run<Server>()
    port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
    // The adapter binds process-wide shutdown hooks once, when it starts: leave the process as found.
    for (const name of ['SIGINT', 'SIGTERM'] as const) {
      process.listeners(name).filter((listener) => !signalListeners[name].includes(listener)).forEach((listener) => process.off(name, listener))
    }
    restoreEnv('PORT', previousEnv.PORT)
    restoreEnv('HOST', previousEnv.HOST)
  })

  beforeEach(() => {
    // The handler reports what it answers; keep a negative-path suite readable.
    vi.spyOn(Logger.getInstance(), 'error').mockImplementation(() => {})
  })

  afterEach(() => { vi.restoreAllMocks() })

  describe('a client that asks for JSON', () => {
    it('gets a 400 JSON error for a body that is not JSON', async () => {
      const reply = await ask({ accept: JSON_TYPE, contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('application/json')
      expect(JSON.parse(reply.body)).toEqual({ error: expect.stringContaining('Failed to parse the request body') })
      expect(reply.body).not.toContain('<html')
    })

    it('gets a 413 JSON error for a body over the limit', async () => {
      const reply = await ask({ accept: JSON_TYPE, contentType: JSON_TYPE, body: JSON.stringify({ title: 'x'.repeat(200_000) }) })

      expect(reply.status).toBe(413)
      expect(reply.headers['content-type']).toContain('application/json')
      expect(JSON.parse(reply.body)).toEqual({ error: expect.stringContaining('too large') })
    })

    it('gets a 415 JSON error for an encoding it cannot read', async () => {
      const reply = await ask({ accept: JSON_TYPE, contentType: JSON_TYPE, headers: { 'Content-Encoding': 'nope' }, body: '{"title":"a"}' })

      expect(reply.status).toBe(415)
      expect(reply.headers['content-type']).toContain('application/json')
      expect(JSON.parse(reply.body)).toEqual({ error: expect.stringContaining('Unsupported Content-Encoding') })
    })

    it('gets the status an error declares on its cause, the way the Node adapter reads it', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'forbidden' } })

      expect(reply.status).toBe(403)
      expect(reply.headers['content-type']).toContain('application/json')
      expect(JSON.parse(reply.body)).toEqual({ error: 'Tenant acme is suspended.' })
    })

    it('gets the status an error declares on itself, the way http-core errors do', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'conflict' } })

      expect(reply.status).toBe(409)
      expect(JSON.parse(reply.body)).toEqual({ error: 'That tenant already exists.' })
    })

    it('gets a 500 that says nothing about the cause of a server error', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'plain' } })

      expect(reply.status).toBe(500)
      expect(reply.headers['content-type']).toContain('application/json')
      expect(JSON.parse(reply.body)).toEqual({ error: 'Internal Server Error' })
      expect(reply.body).not.toContain('db-primary')
    })

    it('keeps the cause of a 503 to itself too, whatever status it declared', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'unavailable' } })

      expect(reply.status).toBe(503)
      expect(JSON.parse(reply.body)).toEqual({ error: 'Internal Server Error' })
      expect(reply.body).not.toContain('db-replica')
    })

    it('does not trust a number that is not an error status', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'not-a-status' } })

      expect(reply.status).toBe(500)
      expect(JSON.parse(reply.body)).toEqual({ error: 'Internal Server Error' })
    })

    it('tells caches the answer depends on the Accept header', async () => {
      const reply = await ask({ accept: JSON_TYPE, contentType: JSON_TYPE, body: '{bad' })

      expect(reply.headers.vary).toBe('Accept')
    })

    it('is recognised by the usual client default: JSON first, anything else as a fallback', async () => {
      const reply = await ask({ accept: 'application/json, text/plain, */*', contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('application/json')
    })

    it('still reports the error, since nothing else will', async () => {
      const spy = vi.spyOn(Logger.getInstance(), 'error').mockImplementation(() => {})

      await ask({ method: 'GET', path: '/', accept: JSON_TYPE, headers: { 'X-Adapter-Fail': 'plain' } })

      expect(spy).toHaveBeenCalledWith('connect ECONNREFUSED db-primary.internal:5432', { error: expect.objectContaining({ stack: expect.stringContaining('Error') }) })
    })
  })

  describe('a client that sends JSON and states no preference for the answer', () => {
    it('gets a 400 JSON error (the request body says what the client speaks)', async () => {
      const reply = await ask({ contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('application/json')
    })

    it('gets the same when the only thing it accepts is anything (`*/*`)', async () => {
      const reply = await ask({ accept: '*/*', contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('application/json')
    })
  })

  describe('an XMLHttpRequest that states no preference for the answer', () => {
    it('gets a JSON error', async () => {
      const reply = await ask({ method: 'GET', path: '/', headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-Adapter-Fail': 'plain' } })

      expect(reply.status).toBe(500)
      expect(reply.headers['content-type']).toContain('application/json')
    })
  })

  describe('a browser', () => {
    it('gets the HTML error page, with the 400 and not a 500', async () => {
      const reply = await ask({ accept: BROWSER, contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('text/html')
      expect(reply.body).toContain('<html')
    })

    it('gets the HTML error page with the 413 of a body over the limit', async () => {
      const reply = await ask({ accept: BROWSER, contentType: JSON_TYPE, body: JSON.stringify({ title: 'x'.repeat(200_000) }) })

      expect(reply.status).toBe(413)
      expect(reply.headers['content-type']).toContain('text/html')
      expect(reply.body).toContain('<html')
    })

    it('gets the HTML error page with the status an error declares', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: BROWSER, headers: { 'X-Adapter-Fail': 'forbidden' } })

      expect(reply.status).toBe(403)
      expect(reply.headers['content-type']).toContain('text/html')
      expect(reply.body).toContain('<html')
    })

    it('gets the HTML error page for a server error, and nothing in it names the cause', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: BROWSER, headers: { 'X-Adapter-Fail': 'plain' } })

      expect(reply.status).toBe(500)
      expect(reply.headers['content-type']).toContain('text/html')
      expect(reply.body).not.toContain('db-primary')
    })

    it('gets HTML even from a page that sends a JSON body, because it said it wants HTML', async () => {
      const reply = await ask({ accept: 'text/html', contentType: JSON_TYPE, body: '{bad' })

      expect(reply.status).toBe(400)
      expect(reply.headers['content-type']).toContain('text/html')
    })

    it('tells caches the answer depends on the Accept header', async () => {
      const reply = await ask({ accept: BROWSER, contentType: JSON_TYPE, body: '{bad' })

      expect(reply.headers.vary).toBe('Accept')
    })
  })

  describe('a client that states nothing at all', () => {
    it('gets the HTML error page, with the right status', async () => {
      const reply = await ask({ method: 'GET', path: '/', headers: { 'X-Adapter-Fail': 'forbidden' } })

      expect(reply.status).toBe(403)
      expect(reply.headers['content-type']).toContain('text/html')
    })

    it('gets the HTML error page when it accepts anything', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: '*/*', headers: { 'X-Adapter-Fail': 'plain' } })

      expect(reply.status).toBe(500)
      expect(reply.headers['content-type']).toContain('text/html')
    })
  })

  describe('what does not depend on the Accept header', () => {
    it('carries no Vary for a page that renders', async () => {
      const reply = await ask({ method: 'GET', path: '/', accept: BROWSER })

      expect(reply.status).toBe(200)
      expect(reply.headers.vary).toBeUndefined()
    })
  })
})

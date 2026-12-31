import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { MetaBodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { MetaIncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { MetaServerResponseMiddleware } from '../../src/middleware/ServerResponseMiddleware'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '../../src/options/GcpCloudFunctionsHttpAdapterBlueprint'

type HttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/** The adapter's blueprint with the middleware it is given. */
const withMiddleware = (middleware: unknown[]): any => ({
  stone: {
    ...gcpCloudFunctionsHttpAdapterBlueprint.stone,
    adapters: [{ ...gcpCloudFunctionsHttpAdapterBlueprint.stone.adapters?.[0], middleware }]
  }
})

const DEFAULTS = [MetaIncomingEventMiddleware, MetaServerResponseMiddleware]
const WITH_BODY_MIDDLEWARE = [MetaIncomingEventMiddleware, MetaBodyEventMiddleware, MetaServerResponseMiddleware]

const errors: string[] = []

const recordingLogger: LoggerResolver = () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {}
}) as any

describe('a request body on Cloud Functions, as the Functions Framework hands it over', () => {
  let server: Server | undefined

  afterEach(() => { server?.close(); server = undefined })

  /**
   * A real server that gives the function a request the way the Functions Framework does: the stream
   * is read once, before the function runs, and the request carries the parsed `body` (what
   * `express.json()` leaves) and the untouched bytes on `rawBody`. A second read of the stream would
   * never end, which is how a double read shows.
   */
  async function post (middleware: unknown[], body: string, settings: Record<string, unknown> = {}): Promise<{ status: number, answer: any }> {
    errors.length = 0
    const app = defineStoneApp(
      async (event: any) => ({ method: event.method, size: JSON.stringify(event.body).length }),
      { name: 'orders-api', logger: { resolver: recordingLogger } },
      [withMiddleware(middleware)]
    )
    const handler = await stoneApp({ modules: [app, { stone: { http: settings } }] as any[] }).run<HttpHandler>()

    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const raw = Buffer.concat(chunks)
        Object.assign(req, { rawBody: raw, body: raw.length === 0 ? {} : JSON.parse(raw.toString('utf-8')) })
        void handler(req, res)
      })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')

    const { port } = server.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })

    return { status: response.status, answer: await response.json().catch(() => undefined) }
  }

  it('honours the method override of a form with the default middleware, and reads the stream once', async () => {
    const { status, answer } = await post(DEFAULTS, JSON.stringify({ $method$: 'PUT', name: 'ada' }), { allowMethodOverride: true })

    expect(status).toBe(200)
    expect(answer.method).toBe('PUT')
  })

  it('leaves the method alone when the application turns the override off', async () => {
    const { status, answer } = await post(DEFAULTS, JSON.stringify({ $method$: 'PUT', name: 'ada' }), { allowMethodOverride: false })

    expect(status).toBe(200)
    expect(answer.method).toBe('POST')
  })

  it('bounds the bytes the framework kept by stone.http.body.limit, with or without the body middleware', async () => {
    // The platform has read the request already, but the adapter reads the bytes it kept on `rawBody` by
    // the rule every HTTP adapter shares, the limit included: a body over the key is a 413 everywhere.
    const body = JSON.stringify({ note: 'x'.repeat(300) })

    expect((await post(DEFAULTS, body, { body: { limit: '100b' } })).status).toBe(413)
    expect((await post(WITH_BODY_MIDDLEWARE, body, { body: { limit: '100b' } })).status).toBe(413)
    expect((await post(DEFAULTS, body, { body: { limit: '1kb' } })).status).toBe(200)
    expect((await post(WITH_BODY_MIDDLEWARE, body, { body: { limit: '1kb' } })).status).toBe(200)
  })
})

describe('a stone.http.body.limit that is not a size, on Cloud Functions', () => {
  let server: Server | undefined

  afterEach(() => { server?.close(); server = undefined })

  /** A request whose bytes are on `rawBody` and whose body the framework did not parse: what the middleware reads against the limit. */
  async function postUnparsed (limit: unknown, size: number): Promise<number> {
    errors.length = 0
    const app = defineStoneApp(async () => ({ ok: true }), { name: 'orders-api', logger: { resolver: recordingLogger } }, [withMiddleware(WITH_BODY_MIDDLEWARE)])
    const handler = await stoneApp({ modules: [app, { stone: { http: { body: { limit } } } }] as any[] }).run<HttpHandler>()

    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => { Object.assign(req, { rawBody: Buffer.concat(chunks) }); void handler(req, res) })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')

    const { port } = server.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'x'.repeat(size) })
    })

    return response.status
  }

  it('is an error that names the key, rather than a silent 100000 bytes', async () => {
    // Measured before the fix: the value was read as "no value" and the body was bounded by 100000
    // bytes without a word, whatever the application had written.
    expect(await postUnparsed('a lot', 10)).toBe(500)
    expect(errors.join('\n')).toContain('stone.http.body.limit')
  })

  it('still reads a size written as text, in any case, and a number of bytes', async () => {
    expect(await postUnparsed('2KB', 1000)).toBe(200)
    expect(await postUnparsed('2KB', 3000)).toBe(413)
    expect(await postUnparsed(500, 100)).toBe(200)
    expect(await postUnparsed(500, 600)).toBe(413)
  })
})

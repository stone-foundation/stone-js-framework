import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { codeBlocks, readme, runSnippet, type SnippetModules } from './readmeSnippets'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { stoneApp, defineStoneApp } from '@stone-js/core'
import { type IncomingHttpEvent } from '@stone-js/http-core'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '../../src/options/GcpCloudFunctionsHttpAdapterBlueprint'

type HttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules = (more: SnippetModules = {}): SnippetModules => ({
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/router': async () => await import('@stone-js/router'),
  '@stone-js/gcp-cloud-functions-http-adapter': async () => ({
    ...await import('../../src/decorators/GcpCloudFunctionsHttp'),
    ...await import('../../src/options/GcpCloudFunctionsHttpAdapterBlueprint')
  }),
  ...more
})

/** What the Functions Framework does to a request before the function runs: read the stream, keep it as `rawBody`, parse it into `body`. */
async function frameworkRequest (req: IncomingMessage): Promise<void> {
  const chunks: Buffer[] = []
  for await (const chunk of req) { chunks.push(chunk) }
  const raw = Buffer.concat(chunks)
  const type = req.headers['content-type'] ?? ''
  const text = raw.toString('utf-8')

  Object.assign(req, { rawBody: raw.length === 0 ? undefined : raw })

  if (raw.length === 0) { Object.assign(req, { body: {} }) } else if (type.startsWith('application/json')) { Object.assign(req, { body: JSON.parse(text) }) } else if (type.startsWith('application/x-www-form-urlencoded')) { Object.assign(req, { body: Object.fromEntries(new URLSearchParams(text)) }) } else if (type.startsWith('text/')) { Object.assign(req, { body: text }) } else { Object.assign(req, { body: raw }) }
}

/** A real HTTP server whose requests go through `frameworkRequest`, then through `handler`, as `functions.http` does. */
async function serve (handler: HttpHandler): Promise<{ url: string, server: Server }> {
  const server = createServer((req, res) => { void frameworkRequest(req).then(async () => { await handler(req, res) }) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

/**
 * The "Usage" section of the README, run as written: the three snippets are read from the README
 * itself, compiled the way the build compiles them, and executed on the real adapter, router and
 * kernel behind a real HTTP server. The platform's own SDK (`@google-cloud/functions-framework`) is the
 * one thing not run: a stand-in records what the entry registers with `functions.http(...)`, and the
 * registered handler is served. The README and the test cannot drift apart, because the test has no
 * copy of the snippets.
 */
describe('README: Usage', () => {
  const [declarative, imperative, entry] = codeBlocks('Usage')
  const servers: Server[] = []

  afterEach(() => { for (const server of servers.splice(0)) { server.close() } })

  /** Runs the entry snippet against the stand-in SDK and serves the handler it registers. */
  async function register (code: string, module: Record<string, unknown>, path: string): Promise<{ name: string, url: string }> {
    const registered: Array<{ name: string, handler: HttpHandler }> = []
    const sdk = { http: (name: string, handler: HttpHandler) => { registered.push({ name, handler }) } }

    await runSnippet(code, modules({ '@google-cloud/functions-framework': () => sdk, [path]: () => module }))

    expect(registered).toHaveLength(1)

    const { server, url } = await serve(registered[0].handler)
    servers.push(server)

    return { name: registered[0].name, url }
  }

  it('shows three snippets: the declarative form, the imperative form, and the function entry', () => {
    expect(codeBlocks('Usage')).toHaveLength(3)
  })

  it('Declarative (decorator): the entry registers a handler that answers an HTTP request', async () => {
    const { Application } = await runSnippet(declarative, modules())

    const { name, url } = await register(entry, { Application }, './Application')
    const response = await fetch(`${url}/tasks`)

    expect(name).toBe('stone')
    // The app has no route: the router answers, which is what shows the whole path is wired.
    expect(response.status).toBe(404)
  })

  it('Imperative (blueprint): the entry, with `App` in place of `Application`, registers a handler that answers an HTTP request', async () => {
    const { App } = await runSnippet(imperative, modules())

    const { url } = await register(entry.replaceAll('Application', 'App'), { App }, './App')
    const response = await fetch(`${url}/tasks`)

    expect(response.status).toBe(404)
  })
})

/**
 * The "Request bodies" paragraph of the README. The Functions Framework reads the stream and hands
 * the function the parsed `body` and the untouched `rawBody`: the stand-in above does the same, and the
 * same four requests were measured against the real framework (5.0.5) with the same results.
 */
describe('README: Request bodies', () => {
  /** Posts `body` to a real server running the adapter on its own blueprint, and returns the event the handler received. */
  async function receive (body: string | Buffer | undefined, contentType: string | undefined): Promise<IncomingHttpEvent> {
    const events: IncomingHttpEvent[] = []
    const App = defineStoneApp(async (event: IncomingHttpEvent) => { events.push(event); return {} }, { name: 'orders-api' }, [gcpCloudFunctionsHttpAdapterBlueprint])
    const { server, url } = await serve(await stoneApp({ modules: [App] }).run<HttpHandler>())

    try {
      const headers: Record<string, string> = contentType === undefined ? {} : { 'content-type': contentType }
      const response = await fetch(`${url}/orders`, { method: body === undefined ? 'GET' : 'POST', headers, body: body as BodyInit | undefined })

      expect(response.status).toBe(200)
    } finally {
      server.close()
    }

    expect(events).toHaveLength(1)

    return events[0]
  }

  it('names where each payload is: event.body, event.metadata.rawBody and, for the exact bytes, event.source.rawEvent.rawBody', () => {
    const section = readme.split(/^### /m).find((part) => part.startsWith('Request bodies\n'))

    expect(section).toBeDefined()
    for (const accessor of ['event.body', 'event.metadata.rawBody', 'event.source.rawEvent.rawBody']) {
      expect(section).toContain(accessor)
    }
  })

  it('a JSON body is the parsed value on event.body, and its untouched payload is on event.metadata.rawBody', async () => {
    const event = await receive('{"order":"A-1",  "qty":2}', 'application/json')

    expect(event.body).toEqual({ order: 'A-1', qty: 2 })
    expect(event.metadata.rawBody).toBe('{"order":"A-1",  "qty":2}')
  })

  it('a form body is an object of fields on event.body, and its untouched payload is on event.metadata.rawBody', async () => {
    const event = await receive('order=A-1&qty=2', 'application/x-www-form-urlencoded')

    expect(event.body).toEqual({ order: 'A-1', qty: '2' })
    expect(event.metadata.rawBody).toBe('order=A-1&qty=2')
  })

  it('a text body is a string on event.body, and its untouched payload is on event.metadata.rawBody', async () => {
    const event = await receive('hello', 'text/plain')

    expect(event.body).toBe('hello')
    expect(event.metadata.rawBody).toBe('hello')
  })

  it('a binary body is a Buffer of its exact bytes on event.body and on event.source.rawEvent.rawBody, and decoded as UTF-8 text on event.metadata.rawBody', async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])

    const event = await receive(bytes, 'application/octet-stream')

    expect(event.body).toEqual(bytes)
    expect((event.source.rawEvent as { rawBody: Buffer }).rawBody).toEqual(bytes)
    // Not the bytes: 0xff is not valid UTF-8, so the decoded text cannot give them back.
    expect(event.metadata.rawBody).toBe(bytes.toString('utf-8'))
    expect(Buffer.from(event.metadata.rawBody as string)).not.toEqual(bytes)
  })

  it('a request without a body has an empty body and no raw payload', async () => {
    const event = await receive(undefined, undefined)

    expect(event.body).toEqual({})
    expect(event.metadata.rawBody).toBeUndefined()
  })
})

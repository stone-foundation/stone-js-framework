import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { type AddressInfo } from 'node:net'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '../../src/options/GcpCloudFunctionsHttpAdapterBlueprint'

type HttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/**
 * One request body contract for every HTTP adapter, here on a real server that gives the function a
 * request the way the Functions Framework does: the untouched bytes on `rawBody`.
 *
 * The cases are the file every adapter reads (`@stone-js/http-core/tests/support/bodyContract.json`):
 * the same bytes, with the same Content-Type, must give the handler the same `body`, or the same
 * status. (The Functions Framework answers a malformed JSON itself, before the function runs; what is
 * checked here is the rule the adapter applies to the bytes it keeps.)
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

const quiet: LoggerResolver = () => ({ error: () => {}, warn: () => {}, info: () => {}, debug: () => {}, trace: () => {} }) as any

const opened: Server[] = []

/** Boot the function, with a handler that says what it received, behind a server that sets `rawBody` first. */
async function boot (limit?: string): Promise<Server> {
  const app = defineStoneApp(
    async (event: any) => {
      const body = event.body
      if (body instanceof Uint8Array) { return { bytes: Array.from(body) } }
      const plain = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.getPrototypeOf(body) === Object.prototype
      return { body, plain }
    },
    { name: 'body-contract', logger: { resolver: quiet } },
    [gcpCloudFunctionsHttpAdapterBlueprint as any]
  )
  const blueprints: any[] = [app]
  if (limit !== undefined) { blueprints.push({ stone: { http: { body: { limit } } } }) }
  const handler = await stoneApp({ modules: blueprints }).run<HttpHandler>()

  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks)
      // The framework's own parsers leave `body` as `{}` when a request carries nothing, and keep no `rawBody`.
      Object.assign(req, raw.length === 0 ? { body: {} } : { rawBody: raw })
      void handler(req, res)
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  opened.push(server)

  return server
}

/** One real POST. */
async function post (server: Server, contentType: string | null, payload: Buffer): Promise<{ status: number, json: any }> {
  const { port } = server.address() as AddressInfo
  const headers: Record<string, string> = {}
  if (contentType !== null) { headers['content-type'] = contentType }

  const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers, body: new Uint8Array(payload) })
  const text = await response.text()

  return { status: response.status, json: text.startsWith('{') ? JSON.parse(text) : text }
}

afterAll(async () => {
  await Promise.all(opened.map(async (server) => await new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()) })))
})

describe('the request body contract, on Cloud Functions', () => {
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

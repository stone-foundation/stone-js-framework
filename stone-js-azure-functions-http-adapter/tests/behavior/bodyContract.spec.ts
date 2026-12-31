import { readFileSync } from 'node:fs'
import { serveAzureApp } from './serveApp'

/**
 * One request body contract for every HTTP adapter, here on a real Web `Request`, the one the Azure Functions v4 host hands over, through the real adapter and kernel.
 *
 * The cases are the file every adapter reads (`@stone-js/http-core/tests/support/bodyContract.json`):
 * the same bytes, with the same Content-Type, must give the handler the same `body`, or the same
 * status. One case differs, on purpose: this adapter has no files middleware, so a multipart request
 * is not refused here (there is no parser a refusal could point to); the handler reads its bytes from
 * `metadata.rawBody` and its `body` is `{}`.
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

const MULTIPART = 'multipart with no parser to read it'

/** What the handler is expected to have received: the shared answer, but for the one case that differs here. */
const expected = (c: Case): Case['expect'] => c.name === MULTIPART ? { body: {} } : c.expect

/** What the application's handler answers with: the body it received, in a form that survives JSON. */
const receive = (event: any): unknown => {
  const body = event.body
  if (body instanceof Uint8Array) { return { bytes: Array.from(body) } }
  const plain = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.getPrototypeOf(body) === Object.prototype
  return { body, plain }
}

const payloadOf = (c: Case): Buffer => c.bodyBase64 !== undefined ? Buffer.from(c.bodyBase64, 'base64') : Buffer.from(c.body ?? '', 'utf8')

describe('the request body contract, on the Azure Functions adapter', () => {
  it.each(cases)('$name', async (c) => {
    const blueprints = c.limit === undefined ? [] : [{ stone: { http: { body: { limit: c.limit } } } }] as any
    const handle = await serveAzureApp(receive, { blueprints })
    const headers: Record<string, string> = c.contentType === null ? {} : { 'content-type': c.contentType }

    // Bytes, not a string: a string body makes `Request` add a `text/plain` content type of its own.
    const response = await handle(new Request('https://example.test/', { method: 'POST', headers, body: new Uint8Array(payloadOf(c)), duplex: 'half' } as RequestInit))

    const want = expected(c)
    if (want.status !== undefined) {
      expect(response.status).toBe(want.status)
      return
    }

    const reply: any = await response.json()
    expect(response.status).toBe(200)
    if (want.bytes !== undefined) { expect(reply.bytes).toEqual(want.bytes) } else { expect(reply.body).toEqual(want.body) }
    if (want.plainObject === true) { expect(reply.plain).toBe(true) }
  })
})

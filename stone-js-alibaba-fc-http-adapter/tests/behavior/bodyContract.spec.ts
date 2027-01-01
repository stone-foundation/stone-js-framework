import { readFileSync } from 'node:fs'
import { serveAlibabaApp } from './serveApp'

/**
 * One request body contract for every HTTP adapter, here on a request object as the FC runtime hands it over (the body already read into a `Buffer`).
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

describe('the request body contract, on the Alibaba FC adapter', () => {
  it.each(cases)('$name', async (c) => {
    const blueprints = c.limit === undefined ? [] : [{ stone: { http: { body: { limit: c.limit } } } }] as any
    const handle = await serveAlibabaApp(receive, { blueprints })
    const headers: Record<string, string> = { host: 'example.test' }
    if (c.contentType !== null) { headers['content-type'] = c.contentType }

    const answer = await handle({ method: 'POST', path: '/', headers, body: payloadOf(c) })

    const want = expected(c)
    if (want.status !== undefined) {
      expect(answer.status).toBe(want.status)
      return
    }

    const reply = JSON.parse(String(answer.body))
    expect(answer.status).toBe(200)
    if (want.bytes !== undefined) { expect(reply.bytes).toEqual(want.bytes) } else { expect(reply.body).toEqual(want.body) }
    if (want.plainObject === true) { expect(reply.plain).toBe(true) }
  })
})

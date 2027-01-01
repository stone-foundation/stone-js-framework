import { readFileSync } from 'node:fs'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'

/**
 * One request body contract for every HTTP adapter, here on raw Tencent API Gateway events.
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

const quiet: LoggerResolver = () => ({ error: () => {}, warn: () => {}, info: () => {}, debug: () => {}, trace: () => {} }) as any

/** A Tencent API Gateway event for `POST /orders` carrying the case's body, as the platform delivers it. */
function eventFor (c: Case): Record<string, unknown> {
  const bytes = c.bodyBase64 !== undefined ? Buffer.from(c.bodyBase64, 'base64') : Buffer.from(c.body ?? '', 'utf8')
  const headers: Record<string, string> = { host: 'service-abc123-1250000000.gz.apigw.tencentcs.com', 'content-length': String(bytes.length) }
  if (c.contentType !== null) { headers['content-type'] = c.contentType }

  // Text travels as text, and only bytes that are not UTF-8 text travel base64 encoded.
  const isBase64Encoded = c.bodyBase64 !== undefined
  const body = isBase64Encoded ? bytes.toString('base64') : (c.body ?? '')

  const cased: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) { cased[name.replace(/(^|-)([a-z])/g, (_m, dash, letter) => dash + letter.toUpperCase())] = value }

  return {
    path: '/orders',
    httpMethod: 'POST',
    headers: cased,
    queryString: {},
    requestContext: { serviceId: 'service-abc123', path: '/orders', httpMethod: 'POST', sourceIp: '203.0.113.7', stage: 'release' },
    body,
    isBase64Encoded
  }
}

/** The real adapter, kernel and body reader, and one real handler that says what it received. */
async function call (rawEvent: Record<string, unknown>, limit?: string): Promise<{ statusCode: number, json: any }> {
  const app = defineStoneApp(
    async (event: any) => {
      const body: any = event.body
      if (body instanceof Uint8Array) { return { bytes: Array.from(body) } }
      const plain = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.getPrototypeOf(body) === Object.prototype
      return { body, plain }
    },
    { name: 'orders-api', logger: { resolver: quiet } },
    [tencentScfHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (limit !== undefined) { blueprints.push({ stone: { http: { body: { limit } } } }) }

  const handler: any = await stoneApp({ modules: blueprints }).run()
  const response = await handler(rawEvent, {})

  return { statusCode: response.statusCode, json: typeof response.body === 'string' && response.body.startsWith('{') ? JSON.parse(response.body) : response.body }
}

describe('the request body contract, on Tencent API Gateway events', () => {
  it.each(cases)('$name', async (c) => {
    const reply = await call(eventFor(c), c.limit)

    if (c.expect.status !== undefined) {
      expect(reply.statusCode).toBe(c.expect.status)
      return
    }

    expect(reply.statusCode).toBe(200)
    if (c.expect.bytes !== undefined) {
      expect(reply.json.bytes).toEqual(c.expect.bytes)
    } else {
      expect(reply.json.body).toEqual(c.expect.body)
    }
    if (c.expect.plainObject === true) { expect(reply.json.plain).toBe(true) }
  })
})

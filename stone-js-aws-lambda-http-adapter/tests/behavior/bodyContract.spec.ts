import { readFileSync } from 'node:fs'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

/**
 * One request body contract for every HTTP adapter, here on raw API Gateway (HTTP API, payload v2) events.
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

/** A API Gateway (HTTP API, payload v2) event for `POST /orders` carrying the case's body, as the platform delivers it. */
function eventFor (c: Case): Record<string, unknown> {
  const bytes = c.bodyBase64 !== undefined ? Buffer.from(c.bodyBase64, 'base64') : Buffer.from(c.body ?? '', 'utf8')
  const headers: Record<string, string> = { host: 'abc123.execute-api.eu-west-1.amazonaws.com', 'content-length': String(bytes.length) }
  if (c.contentType !== null) { headers['content-type'] = c.contentType }

  // Text travels as text, and only bytes that are not UTF-8 text travel base64 encoded.
  const isBase64Encoded = c.bodyBase64 !== undefined
  const body = isBase64Encoded ? bytes.toString('base64') : (c.body ?? '')

  return {
    version: '2.0',
    routeKey: 'POST /orders',
    rawPath: '/orders',
    rawQueryString: '',
    headers,
    requestContext: {
      accountId: '123456789012',
      apiId: 'abc123',
      domainName: 'abc123.execute-api.eu-west-1.amazonaws.com',
      http: { method: 'POST', path: '/orders', protocol: 'HTTP/1.1', sourceIp: '203.0.113.7', userAgent: 'curl/8.4.0' },
      requestId: 'Lq2hQhZtoAMEJ1w=',
      routeKey: 'POST /orders',
      stage: '$default'
    },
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
    [awsLambdaHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (limit !== undefined) { blueprints.push({ stone: { http: { body: { limit } } } }) }

  const handler: any = await stoneApp({ modules: blueprints }).run()
  const response = await handler(rawEvent, {})

  return { statusCode: response.statusCode, json: typeof response.body === 'string' && response.body.startsWith('{') ? JSON.parse(response.body) : response.body }
}

describe('the request body contract, on API Gateway (HTTP API, payload v2) events', () => {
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

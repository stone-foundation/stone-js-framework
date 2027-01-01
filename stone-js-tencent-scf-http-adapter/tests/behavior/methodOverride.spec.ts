import { stoneApp, defineStoneApp } from '@stone-js/core'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'

/** A Tencent API Gateway (proxy integration) event, as the gateway delivers it. */
const gatewayEvent = (method: string, body: string, headers: Record<string, string> = {}): Record<string, unknown> => ({
  path: '/orders/1',
  httpMethod: method,
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(body)),
    Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com',
    ...headers
  },
  queryString: {},
  requestContext: { serviceId: 'service-abc123', path: '/orders/1', httpMethod: method, sourceIp: '203.0.113.7', stage: 'release' },
  body,
  isBase64Encoded: false
})

/** The method the handler of the application sees for an event, with the application's `allowMethodOverride`. */
async function methodSeenFor (rawEvent: Record<string, unknown>, allowMethodOverride?: boolean): Promise<string> {
  const seen: string[] = []

  const app = defineStoneApp(
    async (event: any) => { seen.push(event.method); return { ok: true } },
    { name: 'orders-api' },
    [tencentScfHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (allowMethodOverride !== undefined) { blueprints.push({ stone: { http: { allowMethodOverride } } }) }

  const lambdaHandler: any = await stoneApp({ modules: blueprints }).run()
  const response = await lambdaHandler(rawEvent, {})

  expect(response).toMatchObject({ statusCode: 200 })

  return seen[0]
}

describe('the method override of a form, on Tencent API Gateway events', () => {
  it('is an opt-in: a POST stays a POST until the application turns the override on', async () => {
    expect(await methodSeenFor(gatewayEvent('POST', '{"$method$":"DELETE"}'))).toBe('POST')
    expect(await methodSeenFor(gatewayEvent('POST', '{}', { 'X-HTTP-Method-Override': 'PUT' }))).toBe('POST')
    expect(await methodSeenFor(gatewayEvent('POST', 'a=1&%24method%24=PUT', { 'Content-Type': 'application/x-www-form-urlencoded' }))).toBe('POST')
  })

  it('turns a POST into the method its body asks for, as it does on the Node adapter', async () => {
    expect(await methodSeenFor(gatewayEvent('POST', '{"$method$":"DELETE"}'), true)).toBe('DELETE')
    expect(await methodSeenFor(gatewayEvent('POST', '{"$method$":"PUT","name":"x"}'), true)).toBe('PUT')
    expect(await methodSeenFor(gatewayEvent('POST', '{"$method$":"patch"}'), true)).toBe('PATCH')
  })

  it('turns a POST into the method the X-HTTP-Method-Override header asks for', async () => {
    expect(await methodSeenFor(gatewayEvent('POST', '{}', { 'X-HTTP-Method-Override': 'PUT' }), true)).toBe('PUT')
  })

  it('turns a POST with a form body into the method its `$method$` field asks for', async () => {
    const body = 'name=x&%24method%24=DELETE'

    expect(await methodSeenFor(gatewayEvent('POST', body, { 'Content-Type': 'application/x-www-form-urlencoded' }), true)).toBe('DELETE')
  })

  it.each(['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('never turns a %s into another method', async (method) => {
    // Measured before the fix: a `GET` whose JSON body said `{"$method$":"DELETE"}` reached the handler
    // as a `DELETE`. A cross-site form or an image tag can send a GET, and the CSRF checks that look at
    // the method were told it was a DELETE that nobody had sent.
    expect(await methodSeenFor(gatewayEvent(method, '{"$method$":"DELETE"}'), true)).toBe(method)
    expect(await methodSeenFor(gatewayEvent(method, '{}', { 'X-HTTP-Method-Override': 'DELETE' }), true)).toBe(method)
  })

  it.each(['GET', 'HEAD', 'CONNECT', 'TRACE', 'OPTIONS', 'POST', 'FOO', ''])('never turns a POST into %j: only PUT, PATCH and DELETE are targets', async (target) => {
    expect(await methodSeenFor(gatewayEvent('POST', JSON.stringify({ $method$: target })), true)).toBe('POST')
  })

  it('does nothing when the application turned the override off again with stone.http.allowMethodOverride', async () => {
    // Measured before the fix: the key was read by the Node adapter and ignored by this one.
    expect(await methodSeenFor(gatewayEvent('POST', '{"$method$":"DELETE"}'), false)).toBe('POST')
    expect(await methodSeenFor(gatewayEvent('POST', '{}', { 'X-HTTP-Method-Override': 'DELETE' }), false)).toBe('POST')
    expect(await methodSeenFor(gatewayEvent('POST', 'a=1&%24method%24=PUT', { 'Content-Type': 'application/x-www-form-urlencoded' }), false)).toBe('POST')
  })
})

import { stoneApp, defineStoneApp } from '@stone-js/core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

/** An API Gateway HTTP API (payload v2) event, as AWS delivers it. */
const httpApiEvent = (method: string, body: string, headers: Record<string, string> = {}): Record<string, unknown> => ({
  version: '2.0',
  routeKey: `${method} /orders/1`,
  rawPath: '/orders/1',
  rawQueryString: '',
  headers: {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(body)),
    host: 'abc123.execute-api.eu-west-1.amazonaws.com',
    ...headers
  },
  requestContext: {
    domainName: 'abc123.execute-api.eu-west-1.amazonaws.com',
    http: { method, path: '/orders/1', protocol: 'HTTP/1.1', sourceIp: '203.0.113.7' },
    stage: '$default'
  },
  body,
  isBase64Encoded: false
})

/** The method the handler of the application sees for an event, with the application's `allowMethodOverride`. */
async function methodSeenFor (rawEvent: Record<string, unknown>, allowMethodOverride?: boolean): Promise<string> {
  const seen: string[] = []

  const app = defineStoneApp(
    async (event: any) => { seen.push(event.method); return { ok: true } },
    { name: 'orders-api' },
    [awsLambdaHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (allowMethodOverride !== undefined) { blueprints.push({ stone: { http: { allowMethodOverride } } }) }

  const lambdaHandler: any = await stoneApp({ modules: blueprints }).run()
  const response = await lambdaHandler(rawEvent, {})

  expect(response).toMatchObject({ statusCode: 200 })

  return seen[0]
}

describe('the method override of a form, on API Gateway events', () => {
  it('is an opt-in: a POST stays a POST until the application turns the override on', async () => {
    expect(await methodSeenFor(httpApiEvent('POST', '{"$method$":"DELETE"}'))).toBe('POST')
    expect(await methodSeenFor(httpApiEvent('POST', '{}', { 'x-http-method-override': 'PUT' }))).toBe('POST')
    expect(await methodSeenFor(httpApiEvent('POST', 'a=1&%24method%24=PUT', { 'content-type': 'application/x-www-form-urlencoded' }))).toBe('POST')
  })

  it('turns a POST into the method its body asks for, as it does on the Node adapter', async () => {
    expect(await methodSeenFor(httpApiEvent('POST', '{"$method$":"DELETE"}'), true)).toBe('DELETE')
    expect(await methodSeenFor(httpApiEvent('POST', '{"$method$":"PUT","name":"x"}'), true)).toBe('PUT')
    expect(await methodSeenFor(httpApiEvent('POST', '{"$method$":"patch"}'), true)).toBe('PATCH')
  })

  it('turns a POST into the method the X-HTTP-Method-Override header asks for', async () => {
    expect(await methodSeenFor(httpApiEvent('POST', '{}', { 'x-http-method-override': 'PUT' }), true)).toBe('PUT')
  })

  it('turns a POST with a form body into the method its `$method$` field asks for', async () => {
    const body = 'name=x&%24method%24=DELETE'

    expect(await methodSeenFor(httpApiEvent('POST', body, { 'content-type': 'application/x-www-form-urlencoded' }), true)).toBe('DELETE')
  })

  it.each(['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('never turns a %s into another method', async (method) => {
    // Measured before the fix: a `GET` whose JSON body said `{"$method$":"DELETE"}` reached the handler
    // as a `DELETE`. A cross-site form or an image tag can send a GET, and the CSRF checks that look at
    // the method were told it was a DELETE that nobody had sent.
    expect(await methodSeenFor(httpApiEvent(method, '{"$method$":"DELETE"}'), true)).toBe(method)
    expect(await methodSeenFor(httpApiEvent(method, '{}', { 'x-http-method-override': 'DELETE' }), true)).toBe(method)
  })

  it.each(['GET', 'HEAD', 'CONNECT', 'TRACE', 'OPTIONS', 'POST', 'FOO', ''])('never turns a POST into %j: only PUT, PATCH and DELETE are targets', async (target) => {
    expect(await methodSeenFor(httpApiEvent('POST', JSON.stringify({ $method$: target })), true)).toBe('POST')
  })

  it('does nothing when the application turned the override off again with stone.http.allowMethodOverride', async () => {
    // Measured before the fix: the key was read by the Node adapter and ignored by this one.
    expect(await methodSeenFor(httpApiEvent('POST', '{"$method$":"DELETE"}'), false)).toBe('POST')
    expect(await methodSeenFor(httpApiEvent('POST', '{}', { 'x-http-method-override': 'DELETE' }), false)).toBe('POST')
    expect(await methodSeenFor(httpApiEvent('POST', 'a=1&%24method%24=PUT', { 'content-type': 'application/x-www-form-urlencoded' }), false)).toBe('POST')
  })

  it('reads the method of an API Gateway REST API (payload v1) event the same way', async () => {
    const v1 = (method: string, body: string): Record<string, unknown> => ({
      resource: '/orders/{id}',
      path: '/orders/1',
      httpMethod: method,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)), Host: 'abc123.execute-api.eu-west-1.amazonaws.com' },
      multiValueHeaders: { 'Content-Type': ['application/json'] },
      queryStringParameters: null,
      multiValueQueryStringParameters: null,
      requestContext: { stage: 'prod', identity: { sourceIp: '203.0.113.7' }, httpMethod: method },
      body,
      isBase64Encoded: false
    })

    expect(await methodSeenFor(v1('POST', '{"$method$":"DELETE"}'), true)).toBe('DELETE')
    expect(await methodSeenFor(v1('GET', '{"$method$":"DELETE"}'), true)).toBe('GET')
  })
})

import { stoneApp, defineStoneApp } from '@stone-js/core'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

/** An API Gateway REST API (payload v1) event, as AWS delivers it: `headers` holds the LAST value of each header. */
const restApiEvent = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  resource: '/profile',
  path: '/profile',
  httpMethod: 'GET',
  headers: { Cookie: 'theme=dark', Host: 'abc123.execute-api.eu-west-1.amazonaws.com', 'X-Tag': 'two' },
  multiValueHeaders: {
    Cookie: ['session=abc', 'theme=dark'],
    Host: ['abc123.execute-api.eu-west-1.amazonaws.com'],
    'X-Tag': ['one', 'two']
  },
  queryStringParameters: null,
  multiValueQueryStringParameters: null,
  pathParameters: null,
  stageVariables: null,
  requestContext: { accountId: '123456789012', stage: 'prod', requestId: 'req-1', identity: { sourceIp: '203.0.113.7' }, resourcePath: '/profile', httpMethod: 'GET', apiId: 'abc123' },
  body: null,
  isBase64Encoded: false,
  ...overrides
})

/** An API Gateway HTTP API (payload v2) event: repeated headers are already joined, cookies are a list. */
const httpApiEvent = (): Record<string, unknown> => ({
  version: '2.0',
  routeKey: 'GET /profile',
  rawPath: '/profile',
  rawQueryString: '',
  cookies: ['session=abc', 'theme=dark'],
  headers: { host: 'abc123.execute-api.eu-west-1.amazonaws.com', 'x-tag': 'one,two' },
  requestContext: { http: { method: 'GET', path: '/profile', protocol: 'HTTP/1.1', sourceIp: '203.0.113.7' }, stage: '$default' },
  isBase64Encoded: false
})

/** What the application saw of the request, and what its answer is once AWS reads it. */
async function call (rawEvent: Record<string, unknown>, handler: (event: any) => unknown): Promise<any> {
  const app = defineStoneApp(handler as any, { name: 'profile-api' }, [awsLambdaHttpAdapterBlueprint])
  const lambdaHandler: any = await stoneApp({ modules: [app] }).run()

  return await lambdaHandler(rawEvent, {})
}

describe('a request whose headers are repeated (API Gateway REST, payload v1)', () => {
  it('keeps every value of a repeated header, not the last one only', async () => {
    let tag: unknown

    await call(restApiEvent(), (event) => { tag = event.getHeader('x-tag'); return { ok: true } })

    expect(tag).toBe('one, two')
  })

  it('reads every cookie of the request, not the last Cookie header only', async () => {
    const seen: Record<string, unknown> = {}

    await call(restApiEvent(), (event) => {
      seen.session = event.getCookie('session')?.value
      seen.theme = event.getCookie('theme')?.value
      return { ok: true }
    })

    expect(seen).toEqual({ session: 'abc', theme: 'dark' })
  })

  it('reads a header that is only in headers, when multiValueHeaders does not carry it', async () => {
    let seen: unknown

    await call(restApiEvent({ multiValueHeaders: { 'X-Tag': ['one', 'two'] } }), (event) => { seen = event.getHeader('host'); return { ok: true } })

    expect(seen).toBe('abc123.execute-api.eu-west-1.amazonaws.com')
  })
})

describe('a response that sets several cookies', () => {
  const answer = (): OutgoingHttpResponse => OutgoingHttpResponse
    .create({ content: { ok: true }, statusCode: 200 })
    .setCookie('session', 'abc', { httpOnly: true })
    .setCookie('theme', 'dark', { path: '/' })

  it('is sent with one Set-Cookie value each on API Gateway REST (payload v1)', async () => {
    const response = await call(restApiEvent(), answer)

    expect(response.multiValueHeaders['set-cookie']).toHaveLength(2)
    expect(response.multiValueHeaders['set-cookie'][0]).toMatch(/^session=abc/)
    expect(response.multiValueHeaders['set-cookie'][1]).toMatch(/^theme=dark/)
    expect(response.headers['set-cookie']).toBeUndefined()
  })

  it('is sent in the cookies field on API Gateway HTTP API (payload v2)', async () => {
    const response = await call(httpApiEvent(), answer)

    expect(response.cookies).toHaveLength(2)
    expect(response.cookies[0]).toMatch(/^session=abc/)
    expect(response.cookies[1]).toMatch(/^theme=dark/)
  })
})

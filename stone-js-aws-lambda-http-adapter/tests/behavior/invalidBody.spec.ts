import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

/** A logger that records the error messages it is given, so a test can tell that a failure was logged. */
const recordingLogger = (errors: string[] = [], infos: string[] = []): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** An API Gateway HTTP API (payload v2) event for `POST /orders`, as AWS delivers it. */
const httpApiEvent = (body: string, headers: Record<string, string> = {}, isBase64Encoded = false): Record<string, unknown> => ({
  version: '2.0',
  routeKey: 'POST /orders',
  rawPath: '/orders',
  rawQueryString: '',
  headers: {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(body)),
    host: 'abc123.execute-api.eu-west-1.amazonaws.com',
    'user-agent': 'curl/8.4.0',
    ...headers
  },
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
})

/** An API Gateway REST API (payload v1) event for `POST /orders`, as AWS delivers it. */
const restApiEvent = (body: string): Record<string, unknown> => ({
  resource: '/orders',
  path: '/orders',
  httpMethod: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)), Host: 'abc123.execute-api.eu-west-1.amazonaws.com' },
  multiValueHeaders: { 'Content-Type': ['application/json'] },
  queryStringParameters: null,
  multiValueQueryStringParameters: null,
  pathParameters: null,
  stageVariables: null,
  requestContext: { accountId: '123456789012', resourceId: 'abc', stage: 'prod', requestId: 'c6af9ac6-7b61-11e6-9a41-93e8deadbeef', identity: { sourceIp: '203.0.113.7' }, resourcePath: '/orders', httpMethod: 'POST', apiId: 'abc123' },
  body,
  isBase64Encoded: false
})

/**
 * What the client of the API gets: the real adapter, kernel and body parser, one real handler that
 * counts the calls it receives and echoes the body it was given.
 */
async function call (rawEvent: Record<string, unknown>, options: { limit?: string, errors?: string[], infos?: string[] } = {}): Promise<{ response: any, calls: unknown[] }> {
  const calls: unknown[] = []

  const app = defineStoneApp(
    async (event: any) => { calls.push(event.body); return { received: event.body } },
    { name: 'orders-api', logger: { resolver: recordingLogger(options.errors, options.infos) } },
    [awsLambdaHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (options.limit !== undefined) { blueprints.push({ stone: { http: { body: { limit: options.limit } } } }) }

  const lambdaHandler: any = await stoneApp({ modules: blueprints }).run()

  return { response: await lambdaHandler(rawEvent, {}), calls }
}

describe('a request whose JSON body cannot be parsed', () => {
  it.each([
    ['truncated', '{"order":'],
    ['not JSON at all', 'order=A-1'],
    ['trailing garbage', '{"order":"A-1"} tail'],
    ['single quotes', "{'order':'A-1'}"]
  ])('is a bad request from the client, not a server error: %s', async (_label, body) => {
    const errors: string[] = []
    const infos: string[] = []

    const { response, calls } = await call(httpApiEvent(body), { errors, infos })

    expect(response, `the client sent an unreadable body and got ${JSON.stringify(response)}`).toMatchObject({ statusCode: 400 })
    expect(calls, 'the handler must not run on a body it cannot read').toEqual([])
    // A body the client could not write is the client's: one info line, and nothing at the error level.
    expect(errors).toEqual([])
    expect(infos).toEqual(['Failed to parse request body.'])
  })

  it('is a bad request too when the body is base64 encoded', async () => {
    const body = Buffer.from('{"order":').toString('base64')

    const { response } = await call(httpApiEvent(body, {}, true))

    expect(response).toMatchObject({ statusCode: 400 })
  })

  it('is a bad request on a REST API (payload v1) event too', async () => {
    const { response } = await call(restApiEvent('{"order":'))

    expect(response).toMatchObject({ statusCode: 400 })
  })

  it('names the status it answers with', async () => {
    const { response } = await call(httpApiEvent('{"order":'))

    expect(response).toMatchObject({ statusCode: 400, statusMessage: 'Bad Request' })
  })
})

describe('a request whose body can be parsed', () => {
  it('still reaches the handler', async () => {
    const { response, calls } = await call(httpApiEvent('{"order":"A-1"}'))

    expect(response).toMatchObject({ statusCode: 200 })
    expect(calls).toEqual([{ order: 'A-1' }])
  })

  it('still reaches the handler when the JSON body is empty', async () => {
    const { response, calls } = await call(httpApiEvent('', { 'content-length': '2' }))

    expect(response).toMatchObject({ statusCode: 200 })
    expect(calls).toEqual([{}])
  })
})

describe('a request whose body is larger than the configured limit', () => {
  it('is refused as too large, not as a server error', async () => {
    const { response, calls } = await call(httpApiEvent('{"order":"A-1","note":"' + 'x'.repeat(200) + '"}'), { limit: '100b' })

    expect(response, 'an oversized body is the client\'s doing').toMatchObject({ statusCode: 413, statusMessage: 'Payload Too Large' })
    expect(calls).toEqual([])
  })

  it('is refused at 100kb when no limit is configured, and a body just under it is served', async () => {
    const json = (size: number): string => JSON.stringify({ note: 'x'.repeat(size - '{"note":""}'.length) })

    const over = await call(httpApiEvent(json(100 * 1024 + 1)))
    const under = await call(httpApiEvent(json(100 * 1024)))

    expect(over.response).toMatchObject({ statusCode: 413 })
    expect(under.response).toMatchObject({ statusCode: 200 })
  })
})

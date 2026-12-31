import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

const HOST = 'abc123.execute-api.eu-west-1.amazonaws.com'

/** A logger that records the lines it is given, so a test can tell what was logged at which level. */
const recordingLogger = (errors: string[], infos: string[]): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** An API Gateway HTTP API (payload v2) event for `GET`, as AWS delivers it. */
const httpApiEvent = (rawPath: string, headers: Record<string, string | undefined> = { host: HOST }, rawQueryString = ''): Record<string, unknown> => ({
  version: '2.0',
  routeKey: '$default',
  rawPath,
  rawQueryString,
  headers: Object.fromEntries(Object.entries(headers).filter(([, value]) => value !== undefined)),
  requestContext: {
    domainName: HOST,
    http: { method: 'GET', path: rawPath, protocol: 'HTTP/1.1', sourceIp: '203.0.113.7' },
    stage: '$default'
  },
  isBase64Encoded: false
})

/** An API Gateway REST API (payload v1) event for `GET`. */
const restApiEvent = (path: string, headers: Record<string, string> = { Host: HOST }): Record<string, unknown> => ({
  resource: '/{proxy+}',
  path,
  httpMethod: 'GET',
  headers,
  multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, [value]])),
  queryStringParameters: null,
  requestContext: { domainName: HOST, path, httpMethod: 'GET', identity: { sourceIp: '203.0.113.7' }, stage: 'prod' },
  body: null,
  isBase64Encoded: false
})

interface Outcome { response: any, urls: URL[], errors: string[], infos: string[] }

/** What the client of the API gets, with the real adapter and kernel, and the URL the handler saw. */
async function call (rawEvent: Record<string, unknown>, options: { trusted?: string[] } = {}): Promise<Outcome> {
  const urls: URL[] = []
  const errors: string[] = []
  const infos: string[] = []

  const app = defineStoneApp(
    async (event: any) => { urls.push(event.url); return { host: event.host, pathname: event.pathname } },
    { name: 'orders-api', logger: { resolver: recordingLogger(errors, infos) } },
    [awsLambdaHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (options.trusted !== undefined) { blueprints.push({ stone: { http: { hosts: { trusted: options.trusted } } } }) }

  const lambdaHandler: any = await stoneApp({ modules: blueprints }).run()

  return { response: await lambdaHandler(rawEvent, {}), urls, errors, infos }
}

describe('the URL of a request, on API Gateway events', () => {
  it('is the Host header and the path of the event', async () => {
    const { response, urls } = await call(httpApiEvent('/orders/1', { host: HOST }, 'page=2'))

    expect(response.statusCode).toBe(200)
    expect(urls[0].href).toBe(`https://${HOST}/orders/1?page=2`)
  })

  it('keeps the port of the Host header', async () => {
    // Measured before the fix: the port was dropped, so a domain route written with a port never matched.
    const { urls } = await call(httpApiEvent('/orders/1', { host: 'api.example.com:8443' }))

    expect(urls[0].host).toBe('api.example.com:8443')
  })

  it.each(['//evil.example/admin', '/\\evil.example/admin', '///evil.example/admin'])('refuses the path %j, which names another host: 400, the handler does not run', async (rawPath) => {
    // Measured before the fix: the handler ran with `event.host === 'evil.example'` and `/admin` as its
    // path, whatever the Host header said and whatever `stone.http.hosts.trusted` held.
    const { response, urls, errors, infos } = await call(httpApiEvent(rawPath), { trusted: [HOST] })

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
    expect(errors).toEqual([])
    expect(infos.join('\n')).toContain('Invalid request target')
  })

  it('refuses the same path on a REST API event (payload v1)', async () => {
    const { response, urls } = await call(restApiEvent('//evil.example/admin'), { trusted: [HOST] })

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
  })

  it('serves an ordinary path that holds a double slash after its first segment', async () => {
    const { response, urls } = await call(httpApiEvent('/files//report.txt'))

    expect(response.statusCode).toBe(200)
    expect(urls[0].host).toBe(HOST)
    expect(urls[0].pathname).toBe('/files//report.txt')
  })

  it('refuses a Host header that is not in stone.http.hosts.trusted', async () => {
    const { response, urls } = await call(httpApiEvent('/orders/1', { host: 'evil.example' }), { trusted: [HOST] })

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
  })

  it('uses the domain API Gateway received the request on, when the event has no Host header', async () => {
    // Measured before the fix: the host was the text `undefined`.
    const { response, urls } = await call(httpApiEvent('/orders/1', {}))

    expect(response.statusCode).toBe(200)
    expect(urls[0].host).toBe(HOST)
  })

  it('refuses an event that names no host at all', async () => {
    const event = httpApiEvent('/orders/1', {})
    delete (event.requestContext as Record<string, unknown>).domainName

    const { response, urls } = await call(event)

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
  })
})

import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'

const HOST = 'service-abc123-1250000000.gz.apigw.tencentcs.com'

/** A logger that records the lines it is given, so a test can tell what was logged at which level. */
const recordingLogger = (errors: string[], infos: string[]): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** A Tencent API Gateway (proxy integration) event for `GET`, as the gateway delivers it. */
const gatewayEvent = (path: string, headers: Record<string, string> = { Host: HOST }, queryString: Record<string, string> = {}): Record<string, unknown> => ({
  path,
  httpMethod: 'GET',
  headers,
  queryString,
  requestContext: { serviceId: 'service-abc123', path, httpMethod: 'GET', sourceIp: '203.0.113.7', stage: 'release' },
  body: '',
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
    [tencentScfHttpAdapterBlueprint]
  )

  const blueprints: any[] = [app]
  if (options.trusted !== undefined) { blueprints.push({ stone: { http: { hosts: { trusted: options.trusted } } } }) }

  const scfHandler: any = await stoneApp({ modules: blueprints }).run()

  return { response: await scfHandler(rawEvent, {}), urls, errors, infos }
}

describe('the URL of a request, on Tencent API Gateway events', () => {
  it('is the Host header and the path and the query of the event', async () => {
    const { response, urls } = await call(gatewayEvent('/orders/1', { Host: HOST }, { page: '2' }))

    expect(response.statusCode).toBe(200)
    expect(urls[0].href).toBe(`https://${HOST}/orders/1?page=2`)
  })

  it('keeps the port of the Host header', async () => {
    // Measured before the fix: the port was dropped, so a domain route written with a port never matched.
    const { urls } = await call(gatewayEvent('/orders/1', { Host: 'api.example.com:8443' }))

    expect(urls[0].host).toBe('api.example.com:8443')
  })

  it.each(['//evil.example/admin', '/\\evil.example/admin', '///evil.example/admin'])('refuses the path %j, which names another host: 400, the handler does not run', async (path) => {
    // Measured before the fix: the handler ran with `event.host === 'evil.example'` and `/admin` as its
    // path, whatever the Host header said and whatever `stone.http.hosts.trusted` held.
    const { response, urls, errors, infos } = await call(gatewayEvent(path), { trusted: [HOST] })

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
    expect(errors).toEqual([])
    expect(infos.join('\n')).toContain('Invalid request target')
  })

  it('serves an ordinary path that holds a double slash after its first segment', async () => {
    const { response, urls } = await call(gatewayEvent('/files//report.txt'))

    expect(response.statusCode).toBe(200)
    expect(urls[0].host).toBe(HOST)
    expect(urls[0].pathname).toBe('/files//report.txt')
  })

  it('refuses a Host header that is not in stone.http.hosts.trusted', async () => {
    const { response, urls } = await call(gatewayEvent('/orders/1', { Host: 'evil.example' }), { trusted: [HOST] })

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
  })

  it('refuses an event that names no host, instead of serving it from the host `undefined`', async () => {
    // Measured before the fix: the handler ran with the URL `https://undefined/orders/1`.
    const { response, urls } = await call(gatewayEvent('/orders/1', {}))

    expect(response.statusCode).toBe(400)
    expect(urls).toEqual([])
  })
})

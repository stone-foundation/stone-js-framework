import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { alibabaFcHttpAdapterBlueprint } from '../../src/options/AlibabaFcHttpAdapterBlueprint'

/** A logger that records the lines it is given, so a test can tell what was logged at which level. */
const recordingLogger = (errors: string[], infos: string[]): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** The FC request of a `GET`, as the HTTP trigger hands it to the function (the body is a `Buffer`). */
const fcRequest = (url: string, headers: Record<string, string> = { host: 'fn.example.com' }): Record<string, unknown> => ({
  method: 'GET',
  url,
  path: url,
  headers,
  clientIP: '203.0.113.7',
  body: Buffer.alloc(0)
})

/** The imperative response FC hands the function: the status and the body are what the client gets. */
const fcResponse = (): Record<string, any> => {
  const out: Record<string, any> = {
    headers: {},
    setStatusCode: (code: number) => { out.statusCode = code },
    setHeader: (key: string, value: unknown) => { out.headers[key] = value },
    send: (body?: string | Buffer) => { out.body = body }
  }
  return out
}

interface Outcome { status: number, urls: URL[], errors: string[], infos: string[] }

/** What the client of the function gets, with the real adapter and kernel, and the URL the handler saw. */
async function call (request: Record<string, unknown>): Promise<Outcome> {
  const urls: URL[] = []
  const errors: string[] = []
  const infos: string[] = []

  const app = defineStoneApp(
    async (event: any) => { urls.push(event.url); return { host: event.host } },
    { name: 'orders-api', logger: { resolver: recordingLogger(errors, infos) } },
    [alibabaFcHttpAdapterBlueprint]
  )

  const handler: any = await stoneApp({ modules: [app] }).run()
  const response = fcResponse()

  await handler(request, response, {})

  return { status: response.statusCode, urls, errors, infos }
}

describe('the URL of a request, on Function Compute', () => {
  it('is the Host header and the path and the query of the request', async () => {
    const { status, urls } = await call(fcRequest('/orders/1?page=2'))

    expect(status).toBe(200)
    expect(urls[0].href).toBe('https://fn.example.com/orders/1?page=2')
  })

  it('keeps the port of the Host header', async () => {
    const { urls } = await call(fcRequest('/orders/1', { host: 'fn.example.com:8443' }))

    expect(urls[0].host).toBe('fn.example.com:8443')
  })

  it.each(['//evil.example/admin', '/\\evil.example/admin', 'http://evil.example/admin'])('refuses the path %j, which names another host: 400, the handler does not run', async (url) => {
    // Measured before the fix: the handler ran with `event.host === 'evil.example'` and `/admin` as its path.
    const { status, urls, errors, infos } = await call(fcRequest(url))

    expect(status).toBe(400)
    expect(urls).toEqual([])
    expect(errors).toEqual([])
    expect(infos.join('\n')).toContain('Invalid request target')
  })

  it('serves an ordinary path that holds a double slash after its first segment', async () => {
    const { status, urls } = await call(fcRequest('/files//report.txt'))

    expect(status).toBe(200)
    expect(urls[0].host).toBe('fn.example.com')
    expect(urls[0].pathname).toBe('/files//report.txt')
  })

  it('reads the scheme from x-forwarded-proto, the first hop of a list, in any case', async () => {
    const { urls } = await call(fcRequest('/orders/1', { host: 'fn.example.com', 'x-forwarded-proto': 'HTTP, https' }))

    expect(urls[0].protocol).toBe('http:')
  })

  it('refuses a Host header that is not a host', async () => {
    const { status, urls } = await call(fcRequest('/orders/1', { host: 'evil.example/path' }))

    expect(status).toBe(400)
    expect(urls).toEqual([])
  })
})

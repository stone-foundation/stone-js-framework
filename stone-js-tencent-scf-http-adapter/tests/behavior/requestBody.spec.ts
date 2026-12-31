import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { cloneValue, deepMerge } from '@stone-js/config'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'
import { MetaFilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

/** A logger that records the error messages it is given, so a test can tell that a failure was logged. */
const recordingLogger = (errors: string[] = [], infos: string[] = []): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** A Tencent API Gateway (proxy integration) event for `POST /orders`, as the gateway delivers it. */
const gatewayEvent = (body: string, headers: Record<string, string> = {}, isBase64Encoded = false): Record<string, unknown> => ({
  path: '/orders',
  httpMethod: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(body)),
    Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com',
    'User-Agent': 'curl/8.4.0',
    ...headers
  },
  queryString: {},
  requestContext: { serviceId: 'service-abc123', path: '/orders', httpMethod: 'POST', sourceIp: '203.0.113.7', stage: 'release' },
  body,
  isBase64Encoded
})

/**
 * What the client of the API gets: the real adapter, kernel and body parser, wired by the adapter's
 * own blueprint with nothing added, and one real handler that records what it was given.
 */
async function call (rawEvent: Record<string, unknown>, options: { limit?: string, errors?: string[], infos?: string[], parseUploads?: boolean } = {}): Promise<{ response: any, bodies: unknown[], rawBodies: unknown[] }> {
  const bodies: unknown[] = []
  const rawBodies: unknown[] = []

  // What `@TencentScfHttp({ middleware: [MetaFilesEventMiddleware] })` writes: the adapter's blueprint, with the option merged in.
  const adapter = cloneValue(tencentScfHttpAdapterBlueprint)
  if (options.parseUploads === true) {
    const adapters = adapter.stone.adapters as any[]
    adapters[0] = deepMerge(adapters[0], { middleware: [MetaFilesEventMiddleware] })
  }

  const app = defineStoneApp(
    async (event: any) => { bodies.push(event.body); rawBodies.push(event.metadata?.rawBody); return { received: event.body } },
    { name: 'orders-api', logger: { resolver: recordingLogger(options.errors, options.infos) } },
    [adapter]
  )

  const blueprints: any[] = [app]
  if (options.limit !== undefined) { blueprints.push({ stone: { http: { body: { limit: options.limit } } } }) }

  const scfHandler: any = await stoneApp({ modules: blueprints }).run()

  return { response: await scfHandler(rawEvent, {}), bodies, rawBodies }
}

describe('a POST whose JSON body is valid, on the default blueprint', () => {
  it('reaches the handler with the body the client sent', async () => {
    const { response, bodies } = await call(gatewayEvent('{"order":"A-1","qty":2}'))

    expect(response).toMatchObject({ statusCode: 200 })
    expect(bodies, 'the handler received an empty body instead of the client\'s JSON').toEqual([{ order: 'A-1', qty: 2 }])
    expect(JSON.parse(response.body)).toEqual({ received: { order: 'A-1', qty: 2 } })
  })

  it('still exposes the untouched payload on metadata.rawBody', async () => {
    const { bodies, rawBodies } = await call(gatewayEvent('{"order":"A-1",  "qty":2}'))

    expect(bodies).toEqual([{ order: 'A-1', qty: 2 }])
    expect(rawBodies, 'the payload is exposed exactly as the client sent it, spacing included').toEqual(['{"order":"A-1",  "qty":2}'])
  })

  it('reaches the handler when the body is base64 encoded', async () => {
    const body = Buffer.from('{"order":"A-1"}').toString('base64')

    const { bodies } = await call(gatewayEvent(body, {}, true))

    expect(bodies).toEqual([{ order: 'A-1' }])
  })

  it('reaches the handler as form fields when the body is urlencoded', async () => {
    const { bodies } = await call(gatewayEvent('order=A-1&qty=2', { 'Content-Type': 'application/x-www-form-urlencoded' }))

    expect(bodies).toHaveLength(1)
    expect(Object.fromEntries(bodies[0] as URLSearchParams)).toEqual({ order: 'A-1', qty: '2' })
  })

  it('reaches the handler as text when the body is plain text', async () => {
    const { bodies } = await call(gatewayEvent('hello', { 'Content-Type': 'text/plain' }))

    expect(bodies).toEqual(['hello'])
  })

  it('reaches the handler as bytes, untouched, when the body is binary', async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])

    const { bodies } = await call(gatewayEvent(bytes.toString('base64'), { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) }, true))

    expect(bodies).toEqual([bytes])
  })
})

describe('a request without a usable body, on the default blueprint', () => {
  it('still reaches the handler, with an empty body, when there is none', async () => {
    const event = { ...gatewayEvent(''), httpMethod: 'GET', headers: { Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com' } }

    const { response, bodies } = await call(event)

    expect(response).toMatchObject({ statusCode: 200 })
    expect(bodies).toEqual([{}])
  })

  it('still reaches the handler, with an empty body, when the JSON body is empty', async () => {
    const { response, bodies } = await call(gatewayEvent('', { 'Content-Length': '2' }))

    expect(response).toMatchObject({ statusCode: 200 })
    expect(bodies).toEqual([{}])
  })

  it('leaves a multipart upload alone, however large, for the files middleware that opts in', async () => {
    const upload = '--b\r\nContent-Disposition: form-data; name="f"; filename="a.bin"\r\n\r\n' + 'x'.repeat(200 * 1024) + '\r\n--b--'

    const { response, bodies } = await call(gatewayEvent(upload, { 'Content-Type': 'multipart/form-data; boundary=b' }), { parseUploads: true })

    expect(response, 'a multipart upload must not be refused by the body limit').toMatchObject({ statusCode: 200 })
    expect(bodies).toHaveLength(1)
  })

  it('refuses a multipart upload with 415 when nothing parses it, rather than answering 200 with the upload lost', async () => {
    const upload = '--b\r\nContent-Disposition: form-data; name="f"; filename="a.bin"\r\n\r\nabc\r\n--b--'

    const { response, bodies } = await call(gatewayEvent(upload, { 'Content-Type': 'multipart/form-data; boundary=b' }))

    expect(response).toMatchObject({ statusCode: 415 })
    expect(String(response.body)).toContain('MetaFilesEventMiddleware')
    expect(bodies, 'the handler must not run on an upload it cannot see').toEqual([])
  })
})

describe('a request whose JSON body cannot be parsed', () => {
  it.each([
    ['truncated', '{"order":'],
    ['not JSON at all', 'order=A-1'],
    ['trailing garbage', '{"order":"A-1"} tail'],
    ['single quotes', "{'order':'A-1'}"]
  ])('is a bad request from the client, not a server error: %s', async (_label, body) => {
    const errors: string[] = []
    const infos: string[] = []

    const { response, bodies } = await call(gatewayEvent(body), { errors, infos })

    expect(response, `the client sent an unreadable body and got ${JSON.stringify(response)}`).toMatchObject({ statusCode: 400 })
    expect(bodies, 'the handler must not run on a body it cannot read').toEqual([])
    // A body the client could not write is the client's: one info line, and nothing at the error level.
    expect(errors).toEqual([])
    expect(infos).toEqual(['Failed to parse request body.'])
  })

  it('is a bad request too when the body is base64 encoded', async () => {
    const body = Buffer.from('{"order":').toString('base64')

    const { response } = await call(gatewayEvent(body, {}, true))

    expect(response).toMatchObject({ statusCode: 400 })
  })

  it('names the status it answers with', async () => {
    const { response } = await call(gatewayEvent('{"order":'))

    expect(response).toMatchObject({ statusCode: 400, statusMessage: 'Bad Request' })
  })
})

describe('a request whose body is larger than the configured limit', () => {
  it('is refused as too large, not as a server error', async () => {
    const { response, bodies } = await call(gatewayEvent('{"order":"A-1","note":"' + 'x'.repeat(200) + '"}'), { limit: '100b' })

    expect(response, 'an oversized body is the client\'s doing').toMatchObject({ statusCode: 413, statusMessage: 'Payload Too Large' })
    expect(bodies).toEqual([])
  })

  it('is refused at 100kb when no limit is configured, and a body just under it is served', async () => {
    const json = (size: number): string => JSON.stringify({ note: 'x'.repeat(size - '{"note":""}'.length) })

    const over = await call(gatewayEvent(json(100 * 1024 + 1)))
    const under = await call(gatewayEvent(json(100 * 1024)))

    expect(over.response).toMatchObject({ statusCode: 413 })
    expect(under.response).toMatchObject({ statusCode: 200 })
  })
})

import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { cloneValue, deepMerge } from '@stone-js/config'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'
import { MetaFilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

/** What the application's logger was told, by level. */
interface Logs { error: string[], info: string[] }

const recordingLogger = (logs: Logs): LoggerResolver => () => ({
  error: (message: string) => { logs.error.push(message) },
  warn: () => {},
  info: (message: string) => { logs.info.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

const BOUNDARY = '----stone-test-boundary'

/** A multipart upload of one text field and one file, as the gateway delivers it (text, not base64). */
const multipartBody = (): string => [
  `--${BOUNDARY}`,
  'Content-Disposition: form-data; name="title"',
  '',
  'Quarterly report',
  `--${BOUNDARY}`,
  'Content-Disposition: form-data; name="report"; filename="report.txt"',
  'Content-Type: text/plain',
  '',
  'the file content',
  `--${BOUNDARY}--`,
  ''
].join('\r\n')

/** An API Gateway HTTP API (payload v2) event for `POST /uploads`. */
const uploadEvent = (body: string, contentType: string): Record<string, unknown> => ({
  version: '2.0',
  routeKey: 'POST /uploads',
  rawPath: '/uploads',
  rawQueryString: '',
  headers: { 'content-type': contentType, 'content-length': String(Buffer.byteLength(body)), host: 'abc123.execute-api.eu-west-1.amazonaws.com' },
  requestContext: { http: { method: 'POST', path: '/uploads', protocol: 'HTTP/1.1', sourceIp: '203.0.113.7' }, stage: '$default' },
  body,
  isBase64Encoded: false
})

/** The real adapter and kernel, with the blueprints the test adds, and what the application's logger heard. */
async function call (rawEvent: Record<string, unknown>, options: { limit?: string, parseUploads?: boolean } = {}): Promise<{ response: any, logs: Logs, seen: unknown[] }> {
  const logs: Logs = { error: [], info: [] }
  const seen: unknown[] = []

  // What `@AwsLambdaHttp({ middleware: [MetaFilesEventMiddleware] })` writes: the adapter's blueprint, with the option merged in.
  const adapter = cloneValue(awsLambdaHttpAdapterBlueprint)
  if (options.parseUploads === true) {
    const adapters = adapter.stone.adapters as any[]
    adapters[0] = deepMerge(adapters[0], { middleware: [MetaFilesEventMiddleware] })
  }

  const app = defineStoneApp(
    (event: any) => { seen.push({ body: event.body, files: Object.keys(event.files ?? {}) }); return { ok: true } },
    { name: 'uploads-api', logger: { resolver: recordingLogger(logs) } },
    [adapter]
  )

  const blueprints: any[] = [app]
  if (options.limit !== undefined) { blueprints.push({ stone: { http: { body: { limit: options.limit } } } }) }

  const lambdaHandler: any = await stoneApp({ modules: blueprints }).run()

  return { response: await lambdaHandler(rawEvent, {}), logs, seen }
}

describe('a multipart request when nothing parses uploads', () => {
  it('is refused with 415, not answered 200 with the upload lost', async () => {
    const { response, seen } = await call(uploadEvent(multipartBody(), `multipart/form-data; boundary=${BOUNDARY}`))

    expect(response, 'the upload was lost and the client was answered as if it had worked').toMatchObject({ statusCode: 415 })
    expect(seen, 'the handler must not run on an upload it cannot see').toEqual([])
  })

  it('says, in the log, which module to add and where to bound the uploads', async () => {
    const { logs } = await call(uploadEvent(multipartBody(), `multipart/form-data; boundary=${BOUNDARY}`))

    const line = logs.info.find((message) => message.includes('415'))

    expect(line).toBeDefined()
    expect(line).toContain('MetaFilesEventMiddleware')
    expect(line).toContain('@stone-js/aws-lambda-http-adapter')
    expect(line).toContain('stone.http.files.upload.limits')
  })

  it('tells the client why, since the refusal is of no use if only the server can read it', async () => {
    const { response } = await call(uploadEvent(multipartBody(), `multipart/form-data; boundary=${BOUNDARY}`))

    expect(String(response.body)).toContain('MetaFilesEventMiddleware')
  })

  it('is read when the adapter has the uploads middleware', async () => {
    const { response, seen } = await call(uploadEvent(multipartBody(), `multipart/form-data; boundary=${BOUNDARY}`), { parseUploads: true })

    expect(response).toMatchObject({ statusCode: 200 })
    expect(seen).toEqual([{ body: { title: 'Quarterly report' }, files: ['report'] }])
  })
})

describe('a request refused by the default body limit', () => {
  it('writes, at the info level, which limit refused it and how to raise it', async () => {
    const { response, logs } = await call(uploadEvent('{"note":"' + 'x'.repeat(300) + '"}', 'application/json'), { limit: '100b' })

    expect(response).toMatchObject({ statusCode: 413 })

    const line = logs.info.find((message) => message.includes('413'))

    expect(line).toBeDefined()
    expect(line).toContain('stone.http.body.limit')
    expect(line).toContain('blueprint.set')
    // A count and a key only, never what the client sent.
    expect(line).not.toContain('xxxx')
  })

  it('writes nothing at the info level for a request that is within the limit', async () => {
    const { response, logs } = await call(uploadEvent('{"note":"ok"}', 'application/json'))

    expect(response).toMatchObject({ statusCode: 200 })
    expect(logs.info).toEqual([])
  })
})

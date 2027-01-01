import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { awsLambdaHttpAdapterBlueprint } from '../../src/options/AwsLambdaHttpAdapterBlueprint'

const errors: string[] = []

const recordingLogger: LoggerResolver = () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {}
}) as any

/** An API Gateway HTTP API (payload v2) event for `POST /notes`, with a JSON body of `size` bytes. */
const noteEvent = (size: number): Record<string, unknown> => {
  const body = JSON.stringify({ note: 'x'.repeat(size) })

  return {
    version: '2.0',
    routeKey: 'POST /notes',
    rawPath: '/notes',
    rawQueryString: '',
    headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), host: 'abc123.execute-api.eu-west-1.amazonaws.com' },
    requestContext: { http: { method: 'POST', path: '/notes', protocol: 'HTTP/1.1', sourceIp: '203.0.113.7' }, stage: '$default' },
    body,
    isBase64Encoded: false
  }
}

/** The real adapter and kernel, with a body limit that the application wrote, and whether the handler ran. */
async function post (limit: unknown, size: number): Promise<{ response: any, handled: boolean }> {
  errors.length = 0
  let handled = false

  const app = defineStoneApp(
    () => { handled = true; return { ok: true } },
    { name: 'notes-api', logger: { resolver: recordingLogger } },
    [awsLambdaHttpAdapterBlueprint]
  )
  const lambdaHandler: any = await stoneApp({ modules: [app, { stone: { http: { body: { limit } } } }] }).run()

  return { response: await lambdaHandler(noteEvent(size), {}), handled }
}

describe('a stone.http.body.limit that is not a size, on Lambda', () => {
  it('is an error that names the key, and the handler does not run', async () => {
    // Measured before the fix: the value was read as "no value" and the body was bounded by 100000
    // bytes without a word, whatever the application had written.
    const { response, handled } = await post('a lot', 10)

    expect(response).toMatchObject({ statusCode: 500 })
    expect(handled).toBe(false)
    expect(errors.join('\n')).toContain('stone.http.body.limit')
  })

  it('still reads a size written as text, in any case, and a number of bytes', async () => {
    expect((await post('2KB', 1000)).response).toMatchObject({ statusCode: 200 })
    expect((await post('2KB', 3000)).response).toMatchObject({ statusCode: 413 })
    expect((await post(500, 100)).response).toMatchObject({ statusCode: 200 })
    expect((await post(500, 600)).response).toMatchObject({ statusCode: 413 })
  })
})

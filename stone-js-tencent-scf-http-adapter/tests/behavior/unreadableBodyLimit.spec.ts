import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'

const errors: string[] = []

const recordingLogger: LoggerResolver = () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {}
}) as any

/** A Tencent API Gateway proxy event for `POST /notes`, with a JSON body of `size` bytes. */
const noteEvent = (size: number): Record<string, unknown> => {
  const body = JSON.stringify({ note: 'x'.repeat(size) })

  return {
    path: '/notes',
    httpMethod: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)), Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com' },
    queryString: {},
    requestContext: { serviceId: 'service-abc123', path: '/notes', httpMethod: 'POST', sourceIp: '203.0.113.7', stage: 'release' },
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
    [tencentScfHttpAdapterBlueprint]
  )
  const scfHandler: any = await stoneApp({ modules: [app, { stone: { http: { body: { limit } } } }] }).run()

  return { response: await scfHandler(noteEvent(size), {}), handled }
}

describe('a stone.http.body.limit that is not a size, on Tencent SCF', () => {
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

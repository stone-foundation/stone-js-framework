import { stoneApp, defineStoneApp } from '@stone-js/core'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'

/** A Tencent API Gateway proxy event whose gateway emits multi-value headers: `headers` holds the last value only. */
const gatewayEvent = (): Record<string, unknown> => ({
  path: '/profile',
  httpMethod: 'GET',
  headers: { Cookie: 'theme=dark', Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com', 'X-Tag': 'two' },
  multiValueHeaders: {
    Cookie: ['session=abc', 'theme=dark'],
    'X-Tag': ['one', 'two']
  },
  queryString: {},
  requestContext: { serviceId: 'service-abc123', path: '/profile', httpMethod: 'GET', sourceIp: '203.0.113.7', stage: 'release' },
  isBase64Encoded: false
})

/** The answer of the real adapter and kernel to an event, with the handler of the test. */
async function call (rawEvent: Record<string, unknown>, handler: (event: any) => unknown): Promise<any> {
  const app = defineStoneApp(handler as any, { name: 'profile-api' }, [tencentScfHttpAdapterBlueprint])
  const scfHandler: any = await stoneApp({ modules: [app] }).run()

  return await scfHandler(rawEvent, {})
}

describe('a request whose headers are repeated', () => {
  it('keeps every value of a repeated header, not the last one only', async () => {
    let tag: unknown

    await call(gatewayEvent(), (event) => { tag = event.getHeader('x-tag'); return { ok: true } })

    expect(tag).toBe('one, two')
  })

  it('reads every cookie of the request, not the last Cookie header only', async () => {
    const seen: Record<string, unknown> = {}

    await call(gatewayEvent(), (event) => {
      seen.session = event.getCookie('session')?.value
      seen.theme = event.getCookie('theme')?.value
      return { ok: true }
    })

    expect(seen).toEqual({ session: 'abc', theme: 'dark' })
  })
})

describe('a response that sets several cookies', () => {
  it('is sent with one Set-Cookie value each', async () => {
    const response = await call(gatewayEvent(), () => OutgoingHttpResponse
      .create({ content: { ok: true }, statusCode: 200 })
      .setCookie('session', 'abc', { httpOnly: true })
      .setCookie('theme', 'dark', { path: '/' }))

    expect(response.multiValueHeaders['set-cookie']).toHaveLength(2)
    expect(response.multiValueHeaders['set-cookie'][0]).toMatch(/^session=abc/)
    expect(response.multiValueHeaders['set-cookie'][1]).toMatch(/^theme=dark/)
  })
})

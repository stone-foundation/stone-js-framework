import { CookieSameSite, OutgoingHttpResponse } from '@stone-js/http-core'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

/**
 * The attributes of one `Set-Cookie` header, read back from the wire: `name`, `value`, and every
 * attribute by its lower-cased name (`true` for the ones that carry no value, such as `HttpOnly`).
 */
const parse = (header: string): { name: string, value: string, attributes: Record<string, string | true> } => {
  const [pair, ...rest] = header.split('; ')
  const [name, ...value] = pair.split('=')
  const attributes: Record<string, string | true> = {}

  rest.forEach((attribute) => {
    const [key, ...val] = attribute.split('=')
    attributes[key.toLowerCase()] = val.length === 0 ? true : val.join('=')
  })

  return { name, value: value.join('='), attributes }
}

describe('cookies a response sets, on a real server', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /**
   * Serves a handler that sets the cookies, with `stone.http.cookie.options` as the test says, and
   * returns the cookies as they arrive.
   */
  const cookiesSetBy = async (
    global: Record<string, unknown> | undefined,
    handler: () => OutgoingHttpResponse
  ): Promise<Record<string, ReturnType<typeof parse>>> => {
    app = await serveHandler(handler, {
      configure: (blueprint) => { global !== undefined && blueprint.set('stone.http.cookie.options', global) }
    })

    const response = await send(app.url + '/')
    const headers = response.headers['set-cookie'] ?? []

    return Object.fromEntries(headers.map((header) => [parse(header).name, parse(header)]))
  }

  const respond = (): OutgoingHttpResponse => OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' })

  const GLOBAL = { httpOnly: true, path: '/', sameSite: 'Strict', maxAge: 3600 }

  it('carries the option the call gave, over the application-wide default', async () => {
    // Measured on a real response: `stone.http.cookie.options` was applied over each cookie, so a
    // call to `setCookie` that said `httpOnly: false, path: '/app', sameSite: 'Lax', maxAge: 60` was
    // answered `Max-Age=3600; Path=/; HttpOnly; SameSite=Strict`, and nothing said so.
    const cookies = await cookiesSetBy(GLOBAL, () => respond()
      .setCookie('theme', 'dark', { httpOnly: false, path: '/app', sameSite: CookieSameSite.Lax, maxAge: 60 }))

    expect(cookies.theme.attributes).toEqual({ 'max-age': '60', path: '/app', samesite: 'Lax' })
  })

  it('fills in, from the default, only what the call did not give', async () => {
    const cookies = await cookiesSetBy(GLOBAL, () => respond()
      .setCookie('theme', 'dark', { path: '/app' })
      .setCookie('plain', 'v'))

    expect(cookies.theme.attributes).toEqual({ 'max-age': '3600', path: '/app', httponly: true, samesite: 'Strict' })
    expect(cookies.plain.attributes).toEqual({ 'max-age': '3600', path: '/', httponly: true, samesite: 'Strict' })
  })

  it('treats an option the call left undefined as not given, so it cannot switch a default off', async () => {
    // A security attribute set application-wide must not be lost to `{ secure: undefined }`, which is
    // what `{ secure: isProduction ? true : undefined }` and a missing environment variable produce.
    const cookies = await cookiesSetBy({ ...GLOBAL, secure: true }, () => respond()
      .setCookie('session', 'abc', { secure: undefined, httpOnly: undefined }))

    expect(cookies.session.attributes).toMatchObject({ secure: true, httponly: true })
  })

  it('carries only what the call gave when there is no default', async () => {
    const cookies = await cookiesSetBy(undefined, () => respond().setCookie('theme', 'dark', { path: '/app' }))

    expect(cookies.theme.attributes).toEqual({ path: '/app' })
  })

  it('still expires a cleared cookie when the default has a max age', async () => {
    // `clearCookie` expires a cookie with `maxAge: -1`. The default max age was applied over it, so
    // a cleared cookie came back as `Max-Age=3600` and the browser kept it.
    const cookies = await cookiesSetBy(GLOBAL, () => respond()
      .setCookie('session', 'abc')
      .clearCookie('session'))

    expect(cookies.session.value).toBe('')
    expect(cookies.session.attributes['max-age']).toBe('-1')
  })
})

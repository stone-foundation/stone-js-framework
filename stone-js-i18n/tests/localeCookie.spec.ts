import { resolveLocale } from '../src/resolveLocale'
import { i18nBlueprint } from '../src/options/I18nBlueprint'
import { localeFromEvent } from '../src/helpers'
import { get, RunningApp, serveHandler } from './helpers/serveApp'
// The real HTTP event, reached by path: this package declares no dependency on `http-core`, and
// declaring one is a lockfile change. What `getCookie` answers is only worth asserting on the event an
// adapter really builds.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'
import { CookieCollection } from '../../stone-js-http-core/src/cookies/CookieCollection'

/**
 * The `locale` cookie is the fourth source of the locale of a request (headers, then the `lang` query
 * parameter, then the cookie, then `Accept-Language`). `getCookie` on an HTTP event does not answer the
 * text of the cookie: it answers the `Cookie` object the event parsed, whose text is its `value`. The
 * resolution handed that object to code that reads text (`candidate.trim()`), which threw
 * `TypeError: candidate.trim is not a function`, and every request that carried a locale cookie answered
 * 500. A request without the cookie was fine, so the failure showed up for the visitor who had already
 * chosen a language, and never in a test that built its events by hand.
 */

const locales = ['en', 'fr', 'es']

const catalogs = { en: { translation: { hello: 'Hello' } }, fr: { translation: { hello: 'Bonjour' } }, es: { translation: { hello: 'Hola' } } }

/** The event an adapter builds for a request carrying this `Cookie` header. */
const requestWith = (cookie?: string): IncomingHttpEvent => IncomingHttpEvent.create({
  ip: '127.0.0.1',
  url: new URL('http://localhost/'),
  method: HttpMethods.GET,
  cookies: CookieCollection.create(cookie),
  source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
})

describe('resolveLocale on a real HTTP event', () => {
  it('reads the locale from the cookie the event parsed', () => {
    expect(resolveLocale(requestWith('locale=fr') as any, { locales })).toBe('fr')
  })

  it('reads the cookie under the name the application chose', () => {
    expect(resolveLocale(requestWith('lang=es') as any, { locales, cookie: 'lang' })).toBe('es')
    expect(resolveLocale(requestWith('lang=es') as any, { locales, fallbackLocale: 'en' })).toBe('en')
  })

  it('negotiates the cookie against the supported locales, base language included', () => {
    expect(resolveLocale(requestWith('locale=fr-CA') as any, { locales })).toBe('fr')
    expect(resolveLocale(requestWith('locale=de') as any, { locales, fallbackLocale: 'en' })).toBe('en')
  })

  it('reads a cookie among others', () => {
    expect(resolveLocale(requestWith('session=abc; locale=es; theme=dark') as any, { locales })).toBe('es')
  })

  it('is not asked to read the cookie when the cookie source is off', () => {
    expect(resolveLocale(requestWith('locale=fr') as any, { locales, cookie: false, fallbackLocale: 'en' })).toBe('en')
  })

  it('ignores a cookie that holds a value and not a text, as it ignores an unsupported locale', () => {
    // `$$j$$:` marks a cookie whose value is JSON: the event hands back the parsed object. Such a cookie
    // is not a locale, and a locale is a preference, never a reason to fail a request.
    const json = encodeURIComponent('$$j$$:{"locale":"fr"}')

    expect(resolveLocale(requestWith(`locale=${json}`) as any, { locales, fallbackLocale: 'en' })).toBe('en')
  })

  it('reads a cookie that holds a JSON text', () => {
    expect(resolveLocale(requestWith(`locale=${encodeURIComponent('$$j$$:"fr"')}`) as any, { locales })).toBe('fr')
  })

  it('is untouched when there is no cookie at all', () => {
    expect(resolveLocale(requestWith() as any, { locales, fallbackLocale: 'en' })).toBe('en')
  })
})

describe('the locale cookie, on a real server', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /**
   * An application that answers the locale its request was resolved to, and what it says in it.
   *
   * @returns A function that sends a request to it and gives back the status and the parsed answer.
   */
  const serve = async (): Promise<(path: string, headers: Record<string, string>) => Promise<{ status: number, body: any }>> => {
    app = await serveHandler(
      (event: any) => ({ locale: localeFromEvent(event), hello: event.getMetadataValue('i18n').t('hello') }),
      [i18nBlueprint],
      (blueprint) => { blueprint.set('stone.i18n', { locales, fallbackLocale: 'en', resources: catalogs }) }
    )
    const url = app.url

    return async (path, headers) => {
      const response = await get(`${url}${path}`, headers)
      return { status: response.status, body: response.status === 200 ? JSON.parse(response.body) : response.body }
    }
  }

  it('answers 200 in the language of the cookie', async () => {
    // Measured before the fix: `GET /` with `Cookie: locale=fr` answered 500 `{"error":"Internal Server Error"}`.
    const request = await serve()

    expect(await request('/', { cookie: 'locale=fr' })).toEqual({ status: 200, body: { locale: 'fr', hello: 'Bonjour' } })
  })

  it('answers 200 for a cookie among others, and for a base language', async () => {
    const request = await serve()

    expect(await request('/', { cookie: 'session=abc; locale=es-MX; theme=dark' })).toEqual({ status: 200, body: { locale: 'es', hello: 'Hola' } })
  })

  it('answers 200 in the default language for a cookie that holds nothing usable', async () => {
    const request = await serve()
    const json = encodeURIComponent('$$j$$:{"locale":"fr"}')

    expect(await request('/', { cookie: `locale=${json}` })).toEqual({ status: 200, body: { locale: 'en', hello: 'Hello' } })
    expect(await request('/', { cookie: 'locale=klingon' })).toEqual({ status: 200, body: { locale: 'en', hello: 'Hello' } })
  })

  it('keeps the order of the sources: the query beats the cookie, the cookie beats Accept-Language', async () => {
    const request = await serve()

    expect(await request('/?lang=es', { cookie: 'locale=fr' })).toEqual({ status: 200, body: { locale: 'es', hello: 'Hola' } })
    expect(await request('/', { cookie: 'locale=fr', 'accept-language': 'es' })).toEqual({ status: 200, body: { locale: 'fr', hello: 'Bonjour' } })
  })

  it('falls through to Accept-Language when the cookie is no locale of the application', async () => {
    const request = await serve()

    expect(await request('/', { cookie: 'locale=de', 'accept-language': 'es' })).toEqual({ status: 200, body: { locale: 'es', hello: 'Hola' } })
  })
})

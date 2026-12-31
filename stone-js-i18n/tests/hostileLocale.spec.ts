import { URL } from 'node:url'
import { negotiate, resolveLocale } from '../src/resolveLocale'
import { I18nManager } from '../src/I18nManager'
import { localeFromEvent } from '../src/helpers'
import { i18nBlueprint } from '../src/options/I18nBlueprint'
import { SetLocaleMiddleware } from '../src/middleware/SetLocaleMiddleware'
import { get, RunningApp, serveHandler } from './helpers/serveApp'
// The real HTTP event, reached by path: this package declares no dependency on `http-core`.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'
import { OutgoingHttpResponse } from '../../stone-js-http-core/src/OutgoingHttpResponse'
import { CookieCollection } from '../../stone-js-http-core/src/cookies/CookieCollection'

/**
 * Without `stone.i18n.locales` there is nothing to negotiate against, so any text a caller wrote in
 * `?lang=`, `X-Locale` or the `locale` cookie became the locale of the request, and the first
 * `number()` or `date()` on it threw `RangeError: Incorrect locale information provided`: a 500 for a
 * request that did nothing wrong but be hostile or mistaken. A locale is a preference, never a reason
 * to fail a request, so a tag that is not a language tag is left out like an unsupported one.
 */

const hostile = ['!!!', 'xx_yy', 'en-US-<script>', '__proto__', 'constructor', 'a'.repeat(300), 'fr FR', 'en--US']

describe('negotiating a locale when no locales are configured', () => {
  it.each(hostile)('leaves out %j, which is not a language tag', (candidate) => {
    expect(negotiate(candidate)).toBeUndefined()
    expect(negotiate(candidate, [])).toBeUndefined()
  })

  it('still takes a well-formed tag as written, whatever its case, script or region', () => {
    for (const candidate of ['fr', 'fr-CA', 'FR-ca', 'zh-Hant-TW', 'sr-Latn', 'en-US-u-ca-gregory', ' fr-CA ']) {
      expect(negotiate(candidate)).toBe(candidate.trim())
    }
  })

  it('tells what it left out, once per candidate', () => {
    const seen: string[] = []

    expect(negotiate('xx_yy', undefined, (candidate) => seen.push(candidate))).toBeUndefined()
    expect(negotiate('fr', undefined, (candidate) => seen.push(candidate))).toBe('fr')
    expect(negotiate('', undefined, (candidate) => seen.push(candidate))).toBeUndefined()

    expect(seen).toEqual(['xx_yy'])
  })

  it('does not go and look at a tag that the configured locales already decide', () => {
    const seen: string[] = []

    expect(negotiate('de', ['en', 'fr'], (candidate) => seen.push(candidate))).toBeUndefined()
    expect(negotiate('fr-!!!', ['en', 'fr'], (candidate) => seen.push(candidate))).toBe('fr')

    expect(seen).toEqual([])
  })

  it('falls through to the next source, then to the fallback locale', () => {
    const event: any = { getHeader: (name: string) => name === 'x-locale' ? '!!!' : undefined, get: () => 'fr', getCookie: () => undefined }

    expect(resolveLocale(event, {})).toBe('fr')
    expect(resolveLocale({ ...event, get: () => 'xx_yy' }, { fallbackLocale: 'en' })).toBe('en')
    expect(resolveLocale({ ...event, get: () => 'xx_yy' })).toBeUndefined()
  })
})

describe('the middleware, with hostile locales and nothing configured', () => {
  const log = (): any => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() })

  function setup (logger?: any): SetLocaleMiddleware {
    const options = { locale: 'en' }
    const i18n = I18nManager.create({ ...options, resources: { en: { translation: {} } } } as any)
    const blueprint: any = { get: (key: string, fallback?: unknown) => key === 'stone.i18n' ? options : fallback }
    const container: any = {
      bound: (key: string) => key === 'logger' && logger !== undefined,
      make: () => logger
    }
    return new SetLocaleMiddleware({ i18n, blueprint, container })
  }

  const request = (query: string, headers: Record<string, string> = {}, cookie?: string): IncomingHttpEvent => IncomingHttpEvent.create({
    ip: '127.0.0.1',
    url: new URL(`http://localhost/${query}`),
    method: HttpMethods.GET,
    headers,
    cookies: CookieCollection.create(cookie)
  } as any)

  const answer = (): any => (async () => OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' })) as any

  it('uses the default locale, and the formatters work', async () => {
    const event: any = request('?lang=xx_yy', { 'x-locale': '!!!' }, 'locale=__proto__')

    await setup().handle(event, answer())

    expect(event.getMetadataValue('locale')).toBe('en')
    const i18n = event.getMetadataValue('i18n')
    expect(i18n.number(1234.5)).toBe('1,234.5')
    expect(() => i18n.date(0)).not.toThrow()
  })

  it('writes one info line for each locale it left out, and says what it did', async () => {
    const logger = log()

    await setup(logger).handle(request('?lang=xx_yy', { 'x-locale': '!!!' }, 'locale=fr') as any, answer())

    expect(logger.info).toHaveBeenCalledTimes(2)
    expect(logger.info.mock.calls[0][0]).toMatch(/not a valid language tag/)
    expect(logger.info.mock.calls.map(([, context]: any[]) => context.locale)).toEqual(['!!!', 'xx_yy'])
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('cuts a very long hostile value before it is written to the log', async () => {
    const logger = log()

    await setup(logger).handle(request(`?lang=${'a'.repeat(300)}`) as any, answer())

    expect(String(logger.info.mock.calls[0][1].locale).length).toBeLessThanOrEqual(65)
  })

  it('leaves out a path-based locale that is not a language tag too, and says so', async () => {
    const logger = log()
    const options = { locale: 'en', param: 'lang' }
    const i18n = I18nManager.create({ ...options, resources: { en: { translation: {} } } } as any)
    const blueprint: any = { get: (key: string, fallback?: unknown) => key === 'stone.i18n' ? options : fallback }
    const router = { findParam: async () => 'not_a_locale' }
    const container: any = {
      bound: (key: string) => key === 'logger' || key === 'router',
      make: (key: string) => key === 'logger' ? logger : router
    }
    const event: any = request('')

    await new SetLocaleMiddleware({ i18n, blueprint, container }).handle(event, answer())

    expect(event.getMetadataValue('locale')).toBe('en')
    expect(logger.info).toHaveBeenCalledTimes(1)
    expect(logger.info.mock.calls[0][1]).toEqual({ locale: 'not_a_locale' })
  })

  it('is silent for a good locale, and works with no logger bound', async () => {
    const logger = log()
    const event: any = request('?lang=fr-CA')

    await setup(logger).handle(event, answer())
    await setup().handle(request('?lang=xx_yy') as any, answer())

    expect(event.getMetadataValue('locale')).toBe('fr-CA')
    expect(logger.info).not.toHaveBeenCalled()
  })
})

describe('on a real server with nothing configured', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  const serve = async (): Promise<RunningApp> => {
    app = await serveHandler(
      (event: any) => ({ locale: localeFromEvent(event), amount: event.getMetadataValue('i18n').number(1234.5) }),
      [i18nBlueprint],
      (blueprint) => { blueprint.set('stone.i18n', { locale: 'en' }) }
    )
    return app
  }

  it('answers 200 in the default language to a locale that is not one, from the query, a header or the cookie', async () => {
    const { url } = await serve()
    const expected = { status: 200, body: JSON.stringify({ locale: 'en', amount: '1,234.5' }) }
    const answers = await Promise.all([
      get(`${url}/?lang=xx_yy`),
      get(`${url}/`, { 'x-locale': '!!!' }),
      get(`${url}/`, { cookie: 'locale=__proto__' }),
      get(`${url}/?lang=${'a'.repeat(300)}`),
      get(`${url}/?lang=constructor`)
    ])

    for (const answer of answers) { expect({ status: answer.status, body: answer.body }).toEqual(expected) }
  })

  it('still follows a good locale that no catalog was declared for', async () => {
    const { url } = await serve()

    expect(JSON.parse((await get(`${url}/?lang=fr-CA`)).body)).toEqual({ locale: 'fr-CA', amount: new Intl.NumberFormat('fr-CA').format(1234.5) })
  })
})

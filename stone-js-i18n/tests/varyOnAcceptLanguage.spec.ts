import { URL } from 'node:url'
import { I18nManager } from '../src/I18nManager'
import { SetLocaleMiddleware } from '../src/middleware/SetLocaleMiddleware'
// Real HTTP event and response, reached by path: this package declares no dependency on `http-core`,
// and declaring one is a lockfile change. A response header is only worth asserting on the response
// an adapter really builds.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'
import { OutgoingHttpResponse } from '../../stone-js-http-core/src/OutgoingHttpResponse'

describe('a locale negotiated from Accept-Language', () => {
  it('is announced to caches, because the same URL now answers differently for each language', async () => {
    // The locale is read from the `Accept-Language` header, and the response carried no `Vary`. A
    // shared cache (a CDN, a reverse proxy) then stored the first caller's language under the URL
    // and served it to everyone, unless the operator knew to add the header to the cache key by hand.
    const i18n = I18nManager.create({ locale: 'en', locales: ['en', 'fr'], resources: { en: { translation: {} }, fr: { translation: {} } } })
    const blueprint: any = { get: (key: string, fallback?: unknown) => key === 'stone.i18n' ? { locale: 'en', locales: ['en', 'fr'] } : fallback }
    const middleware = new SetLocaleMiddleware({ i18n, blueprint, container: { bound: () => false } as any })
    const event: any = IncomingHttpEvent.create({
      url: new URL('http://localhost/products'),
      method: HttpMethods.GET,
      headers: { 'Accept-Language': 'fr-FR,fr;q=0.9' }
    } as any)

    const response: any = await middleware.handle(event, (async () => OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' })) as any)

    expect(event.getMetadataValue('locale')).toBe('fr')
    expect(String(response.getHeader('Vary', ''))).toMatch(/accept-language/i)
  })

  const resources = { en: { translation: {} }, fr: { translation: {} } }

  function setup (config: Record<string, unknown> = {}, container: any = { bound: () => false }): SetLocaleMiddleware {
    const options = { locale: 'en', locales: ['en', 'fr'], ...config }
    const i18n = I18nManager.create({ ...options, resources } as any)
    const blueprint: any = { get: (key: string, fallback?: unknown) => key === 'stone.i18n' ? options : fallback }
    return new SetLocaleMiddleware({ i18n, blueprint, container })
  }

  function request (headers: Record<string, string> = { 'Accept-Language': 'fr-FR,fr;q=0.9' }): any {
    return IncomingHttpEvent.create({ url: new URL('http://localhost/products'), method: HttpMethods.GET, headers } as any)
  }

  const answer = (response: any = OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' })): any => (async () => response) as any

  it('merges with the Vary a response already carries instead of replacing it', async () => {
    const earlier = OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' }).addVary('Origin')

    const response: any = await setup().handle(request(), answer(earlier))

    expect(response.vary).toEqual(expect.arrayContaining(['Origin', 'Accept-Language']))
  })

  it('announces it even when the request carried no Accept-Language, because another one would have been answered differently', async () => {
    const event = request({})

    const response: any = await setup().handle(event, answer())

    expect(event.getMetadataValue('locale')).toBe('en')
    expect(String(response.getHeader('Vary', ''))).toMatch(/accept-language/i)
  })

  it('announces each response with the language it negotiated, request after request', async () => {
    const middleware = setup()
    const french = request({ 'Accept-Language': 'fr' })
    const english = request({ 'Accept-Language': 'en' })

    const first: any = await middleware.handle(french, answer())
    const second: any = await middleware.handle(english, answer())

    expect([french.getMetadataValue('locale'), english.getMetadataValue('locale')]).toEqual(['fr', 'en'])
    expect(first.vary).toEqual(['Accept-Language'])
    expect(second.vary).toEqual(['Accept-Language'])
  })

  it('does not announce it when the locale comes from the route, which the URL already carries', async () => {
    const router = { findParam: async () => 'fr' }
    const container: any = { bound: (name: string) => name === 'router', make: () => router }
    const event = request({ 'Accept-Language': 'en' })

    const response: any = await setup({ param: 'lang' }, container).handle(event, answer())

    expect(event.getMetadataValue('locale')).toBe('fr')
    expect(response.getHeader('Vary', '')).toBe('')
  })

  it('still announces it when a route parameter is configured but the route carries none', async () => {
    const router = { findParam: async () => undefined }
    const container: any = { bound: (name: string) => name === 'router', make: () => router }

    const response: any = await setup({ param: 'lang' }, container).handle(request(), answer())

    expect(String(response.getHeader('Vary', ''))).toMatch(/accept-language/i)
  })

  it('does not announce it when the Accept-Language negotiation is turned off', async () => {
    const event = request()

    const response: any = await setup({ acceptLanguage: false }).handle(event, answer())

    expect(event.getMetadataValue('locale')).toBe('en')
    expect(response.getHeader('Vary', '')).toBe('')
  })

  it('does not announce it when there are no supported locales to negotiate against', async () => {
    const response: any = await setup({ locales: undefined }).handle(request(), answer())

    expect(response.getHeader('Vary', '')).toBe('')
  })

  it('leaves a response that has no Vary to announce, and an event that cannot read the header, untouched', async () => {
    const middleware = setup()
    const plain: any = { statusCode: 200 }

    expect(await middleware.handle(request(), answer(plain))).toBe(plain)

    const event: any = request()
    event.acceptsLanguages = undefined
    const response: any = await middleware.handle(event, answer())

    expect(response.getHeader('Vary', '')).toBe('')
  })
})

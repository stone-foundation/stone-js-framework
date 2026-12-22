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
})

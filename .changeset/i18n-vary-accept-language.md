---
"@stone-js/i18n": patch
---

fix(i18n): a response whose locale was negotiated from Accept-Language says so with Vary

The locale of a request is read from the event sources in order: a route parameter, the `x-locale` family of headers, the `lang` query parameter, the `locale` cookie, then the standard `Accept-Language` header. `SetLocaleMiddleware` stored the answer on the event and the response went out without a `Vary` header. The same URL then answers differently for each language, and a shared cache (a CDN, a reverse proxy) stored the first caller's language under that URL and served it to everyone, unless the operator knew to add `Accept-Language` to the cache key by hand.

`SetLocaleMiddleware` now adds `Vary: Accept-Language` to the response when the locale may have been negotiated from that header: the negotiation is on (`acceptLanguage` is not `false`), supported `locales` are configured, and the locale did not come from the route. It is announced whether or not the request carried the header, because another request would have been answered differently. It is merged into any `Vary` the response already has (a CORS `Vary: Origin`, a compression `Vary: Accept-Encoding`) rather than replacing it, through the `addVary` of the HTTP response, which i18n reaches by duck-typing: a response without `addVary` (a CLI or browser response) is left alone, and the module stays free of HTTP vocabulary.

Behaviour change, in the safe direction: a localized HTTP response gains one header. An application that already put `Accept-Language` in its cache key is unaffected. A locale carried by the route (`param: 'lang'`, `/fr/products`) gets no `Vary`, since the URL already holds the language. When an explicit source wins (a cookie, a query parameter, an `x-locale` header) `Vary: Accept-Language` is still announced: it costs some cache fragmentation and never serves a wrong language.

Not covered by this change: a response built for an error thrown by the handler is made after the middleware, so it does not carry the header, and the explicit sources (`Vary: Cookie`, `Vary: X-Locale`) are not announced.

The new tests use the real HTTP event and response: the negotiated language, an existing `Vary` kept, a request without the header, two requests with different languages, a route-carried locale, a configured but absent route parameter, the negotiation turned off, no supported locales, and a response that cannot announce anything.

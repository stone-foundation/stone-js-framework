---
"@stone-js/i18n": patch
---

fix(i18n): a request that carries the locale cookie is answered, in the language of the cookie

The locale of a request is read from the event sources in order: a route parameter, the `x-locale` family of headers, the `lang` query parameter, the `locale` cookie, then the `Accept-Language` header. On an HTTP event, `getCookie` does not answer the text of the cookie: it answers the `Cookie` object the event parsed, whose text is its `value`. The resolution handed that object to code that reads text (`candidate.trim()`), which threw `TypeError: candidate.trim is not a function`, and the request answered 500. Every request that carried a `locale` cookie failed, which is the visitor who had already chosen a language, while a request without the cookie worked. Setting `cookie: false` was the only way out, and it gave up the source.

`resolveLocale` now reads the text of the cookie: the `value` of the `Cookie` an HTTP event answers, or the text itself from an event built by hand, as before. A cookie that holds more than text (a `$$j$$:` value is parsed into the JSON it carries) is no locale and is left out, like a locale the application does not support, so the next source answers. The order of the sources does not change, and neither does any public type: the comment of `LocaleAwareEvent.getCookie` says what an HTTP event answers.

The new tests use the real HTTP event and a real Node server on an ephemeral port: the cookie by its default and by a chosen name, a base language (`es-MX` to `es`), a cookie among others, a JSON value, an unsupported locale, the cookie source turned off, and the order against the query parameter and `Accept-Language`. 11 of the 13 fail on the previous sources; the two that passed pin what did not change.

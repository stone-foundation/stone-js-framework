---
name: stone-js-i18n
description: Explains translations with @stone-js/i18n in a JavaScript or TypeScript Stone.js app, covering @I18n() on the application, catalogs under app/i18n/<locale>/<namespace>.json, the language a request gets (Accept-Language, x-locale, the lang query, a /:locale route prefix), translatorFor(event) and the injected i18n, translations in a React layout or page, and testing translated output. Load when adding translations, when keys come back untranslated, on "Cannot read properties of undefined (reading 'i18next')", or on a 500 for a request that carries a locale cookie.
---

# Translations with @stone-js/i18n

The module resolves a locale for each event, binds a translator to it and gives it to your code. The catalogs
are plain files that the build finds; there is nothing to register. Pages and links of a localized React app are
in `stone-js-react`; routes in `stone-js-routing`.

## Enable it

Enable it by decorator or by blueprint, never by a third way. The decorator goes on the application class:

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { I18n } from '@stone-js/i18n'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@I18n({ locales: ['en', 'fr'], fallbackLocale: 'en', defaultNamespace: 'common' })
@NodeHttp()
@StoneApp({ name: 'site' })
export class Application {}
```

The imperative twin lists the blueprint where the decorator form lists the decorator, and sets options one key
at a time in a configuration:

```js
import { defineStoneApp, defineConfig } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { i18nBlueprint } from '@stone-js/i18n'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const Application = defineStoneApp({ name: 'site' }, [routerBlueprint, nodeHttpAdapterBlueprint, i18nBlueprint])

export const I18nConfig = defineConfig((blueprint) => {
  blueprint.set('stone.i18n.locales', ['en', 'fr'])
  blueprint.set('stone.i18n.fallbackLocale', 'en')
  blueprint.set('stone.i18n.defaultNamespace', 'common')
})
```

- Do not call `blueprint.set(i18nBlueprint)` from a `@Configuration` or a `defineConfig`. It enables the module
  and replaces `stone.i18n` with `{}`, so every catalog and option set before it is gone: the app runs, every key
  comes back as written (`hello`), and nothing is logged at the default level. The same happens with
  `blueprint.set('stone.i18n', { ... })`, which the README's "Configure" example writes. Set the keys one at a time.
- A running server prints `[@stone-js/i18n] No catalogs registered` when it finds nothing to translate with, at the
  `warn` level. The default level is `error`: set `@StoneApp({ logger: { level: 'warn' } })` to see it.

## Catalogs

A catalog is a folder named `i18n` holding `<locale>/<namespace>.json`, at any depth under `app/`:

```
app/i18n/en/common.json   { "hello": "Hello {{name}}!", "items_one": "{{count}} item", "items_other": "{{count}} items" }
app/i18n/fr/common.json   { "hello": "Bonjour {{name}} !", "items_one": "{{count}} article", "items_other": "{{count}} articles" }
```

- Nothing to configure: `@stone-js/i18n` as a direct dependency makes the CLI find the folders, at the start of
  `stone build` and `stone dev` (`i18n: 2 catalog(s), 2 locale(s) (en, fr)` in the output), and load each locale
  on demand.
- The namespace is the file name. The default namespace is `translation`, so with `common.json` the key `hello`
  is not found: set `defaultNamespace: 'common'`, or write `t('common:hello')` or `t('hello', { ns: 'common' })`.
- Plurals use `_one` and `_other` suffixes and `{ count }`.
- A catalog added or renamed while `stone dev` runs is not seen until you restart it: the list is written when
  the command starts (not replayed).

## Translate

```ts
import { EventHandler, Get } from '@stone-js/router'
import { translatorFor, localeFromEvent } from '@stone-js/i18n'

@EventHandler('/greet')
export class Greeter {
  constructor ({ i18n }: { i18n: any }) { this.i18n = i18n }

  private readonly i18n: any

  @Get('/')
  greet (event: any): Record<string, unknown> {
    return {
      bound: translatorFor(event).t('hello', { name: 'Ada' }),
      injected: this.i18n.t('hello', { name: 'Ada' }),
      plural: translatorFor(event).t('items', { count: 3 }),
      locale: localeFromEvent(event)
    }
  }
}
```

The imperative twin is a factory route, since the injected `i18n` needs the container:

```js
import { defineRoute } from '@stone-js/router'
import { translatorFor, localeFromEvent } from '@stone-js/i18n'

export const Greeter = defineRoute(({ i18n }) => (event) => ({
  bound: translatorFor(event).t('hello', { name: 'Ada' }),
  injected: i18n.t('hello', { name: 'Ada' }),
  plural: translatorFor(event).t('items', { count: 3 }),
  locale: localeFromEvent(event)
}), { path: '/greet', method: 'GET', isFactory: true })
```

- Both forms translate in the request's language: `translatorFor(event)` and the injected `i18n`. A request
  for `fr` answers `Bonjour Ada !` from both.
- A function-form handler never receives the container, so it has no `i18n`: it uses `translatorFor(event)`.
- Call `i18n.t(...)`. Taking the method out, `const { t } = i18n`, breaks it:
  `TypeError: Cannot read properties of undefined (reading 'i18next')`.
- Do not use the standalone `t()` the package exports on a server. It reads one process-wide instance, and during
  two concurrent requests (`fr` slow, `en` fast) the slow one gets the other's language. It is for the browser.
- `i18n.forLocale('fr')` gives a translator for a locale you name (an email in the recipient's language).

## Which language a request gets

The first candidate that is in `locales` wins, in this order: a custom `resolver`, the route parameter named by
`param`, the headers `x-locale`, `x-lang`, `x-language`, the query `?lang=`, the cookie `locale`, `Accept-Language`
(by its quality weights), the event's own locale, `fallbackLocale`. A tag is matched to a supported one by its base
(`fr-CA` gives `fr`). An unsupported one (`de`) is skipped and the next candidate is tried, so `x-locale: de` with
`Accept-Language: fr` answers in French, and with nothing else the fallback answers.

- `event.locale` is NOT the request's language. It stayed `en` on a request with `Accept-Language: fr`. Read
  `event.getMetadataValue('locale')` or `localeFromEvent(event)`.
- A request that carries a `locale` cookie answers `500` with `TypeError: candidate.trim is not a function`: the
  cookie lookup hands the resolver a cookie object, not a string. Until it is fixed, turn the lookup off:
  `@I18n({ cookie: false })`. The language then comes from the other sources, a cookie is ignored.

### A language in the path

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { I18n } from '@stone-js/i18n'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing({ prefix: '/:locale' })
@I18n({ locales: ['en', 'fr'], fallbackLocale: 'en', defaultNamespace: 'common', param: 'locale' })
@NodeHttp()
@StoneApp({ name: 'site' })
export class Application {}
```

`/fr/about` is French, `/en/about` English, `/de/about` answers `200` in English (it is not a 404), and `/about`
is a `404`: every route now needs the prefix. A link must hand the parameter over (`stone-js-react`):
`<StoneLink name='about' params={{ locale: 'fr' }}>`. Without it the link renders `href="#"`.

## In the browser

The container lives as long as the tab (see `stone-js-react`), and each event moves the one `i18n` to the
request's language. A page re-renders on each navigation, a layout does not:

```tsx
import { JSX } from 'react'
import { PageLayout, PageLayoutRenderContext, StoneLink, StoneOutlet, useService } from '@stone-js/use-react'
import { useCurrentPath } from './useCurrentPath'

@PageLayout({ name: 'default' })
export class MainLayout {
  render ({ children }: PageLayoutRenderContext): JSX.Element {
    const i18n = useService<any>('i18n')
    const locale = useCurrentPath().split('/')[1]
    const other = locale === 'fr' ? 'en' : 'fr'

    return (
      <div>
        <header>{i18n.forLocale(locale).t('hello', { name: 'Ada' })}</header>
        <StoneLink name='about' params={{ locale: other }}>{other}</StoneLink>
        <StoneOutlet>{children}</StoneOutlet>
      </div>
    )
  }
}
```

`useCurrentPath` is the hook of `stone-js-react`. In a page, `useService('i18n').t('hello', { name: 'Ada' })` is right
after each navigation. In a layout do not read `i18n.locale` or `useRoute()?.params.locale`: they are one navigation behind
when the layout renders. Take the language from the path and ask `forLocale(locale)`.

## Test it

The CLI plugin does not run under `createTestApp`, so no catalog is loaded and every key comes back untranslated,
without the `No catalogs registered` warning that a running server prints. Give the resources, in the shape
`loadTranslations` returns, as a blueprint:

```ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { loadTranslations } from '@stone-js/i18n'

const resources = loadTranslations({
  '/app/i18n/en/common.json': { default: { hello: 'Hello {{name}}!' } },
  '/app/i18n/fr/common.json': { default: { hello: 'Bonjour {{name}} !' } }
})

it('answers in the language of the request', async () => {
  const app = await createTestApp({ blueprint: { stone: { i18n: { resources } } } as any })
  const response = await app.send(makeIncomingHttpEvent({ url: '/greet', headers: { 'accept-language': 'fr' } }))

  expect(response.json().injected).toBe('Bonjour Ada !')
})
```

A header goes in `headers`. A cookie does not: `makeIncomingHttpEvent` does not parse a `cookie` header, so build
the event with `IncomingHttpEvent.create({ ..., cookies: CookieCollection.create('locale=fr') })` from
`@stone-js/http-core`. The application is found from `app/` as in `stone-js-testing`; without an `app/`
folder, list the modules: `createTestApp({ modules: [Application, Greeter], blueprint })`.

## Pitfalls

- Every key comes back as written. Causes, in the order to check: `blueprint.set(i18nBlueprint)` or
  `blueprint.set('stone.i18n', {...})` in a configuration; a namespace that is not `defaultNamespace`; a test with no
  `resources`; a catalog folder that is not under `app/` or whose files are not `<locale>/<namespace>.json`.
- `TypeError: Cannot read properties of undefined (reading 'i18next')`. Cause: `const { t } = i18n`. Fix: `i18n.t(...)`.
- A French request answers in English with `event.locale`. Cause: it is the event's own locale. Fix:
  `localeFromEvent(event)`.
- `500` on a request with a `locale` cookie. Fix: `@I18n({ cookie: false })`.
- A link to a localized route is `href="#"`. Cause: the `locale` parameter is missing. Fix: `params={{ locale }}`.

## Known limits

- Not replayed: `loadTranslations(import.meta.glob('/app/i18n/**/*.json', { eager: true }))` for a test that
  reads the real files (README only), `stone dev` (the restart after adding a catalog), the Intl helpers (`currency`, `date`,
  `relativeTime`, see the package README), lazy catalogs inside a React SSR build, `i18n.setLocale()` driven from a
  language switcher, a custom `resolver`.
- The cookie defect and the replacing `set` above are in the code today; re-read this skill when they are fixed.

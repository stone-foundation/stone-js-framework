# Stone.js · i18n

[![npm license](https://img.shields.io/npm/l/@stone-js/i18n)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/i18n)](https://www.npmjs.com/package/@stone-js/i18n)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/i18n)](https://www.npmjs.com/package/@stone-js/i18n)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic, cloud-native i18n for Stone.js. Drop your translations in any `i18n/<lang>/`
> directory and use them identically on the backend and the frontend. Powered by
> [i18next](https://www.i18next.com), with native `Intl` formatting.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

- **Isomorphic**: the same service (translation, ICU pluralization, formatting) on server and browser.
- **Per-request, concurrency-safe**: each request gets a locale-bound translator; nothing global mutates on the server.
- **Zero to your taste**: load translations by hand, or let the CLI plugin do it with zero config.
- **Agnostic core**: the runtime knows nothing of HTTP/CLI/browser and imports no `node:fs`.

## Install

```bash
npm i @stone-js/i18n
```

Then add one decorator. That is the whole setup:

```ts
import { I18n } from '@stone-js/i18n'
import { StoneApp } from '@stone-js/core'

@I18n()
@StoneApp({ name: 'my-app' })
export class Application {}
```

`@I18n()` registers the service provider (so `constructor ({ i18n })` injects it anywhere), installs
the middleware that resolves the request locale, and lets the build discover your catalogs on its own.
Options only narrow the defaults: `@I18n({ locales: ['en', 'fr'], fallbackLocale: 'en' })`.

The imperative equivalent hands the blueprint to `defineStoneApp`, exactly where the decorator form
lists it:

```ts
import { defineStoneApp } from '@stone-js/core'
import { i18nBlueprint } from '@stone-js/i18n'

export const Application = defineStoneApp(handler, { name: 'my-app' }, [i18nBlueprint])
```

## Translations layout

A catalog is any directory named `i18n`, holding `<locale>/<namespace>.<ext>` files. The simplest
project keeps one:

```
app/i18n/
├─ en/common.json   → { "hello": "Hello {{name}}!", "items_one": "{{count}} item", "items_other": "{{count}} items" }
└─ fr/common.json   → { "hello": "Bonjour {{name}} !", "items_one": "{{count}} article", "items_other": "{{count}} articles" }
```

**Catalogs are found at any depth under `app`**, so a larger codebase can keep translations next to
the code that uses them instead of in one growing directory:

```
app/
├─ i18n/                       ← shared across the app
│  ├─ en/common.json
│  └─ fr/common.json
└─ modules/
   ├─ billing/
   │  ├─ BillingService.ts
   │  └─ i18n/                 ← owned by the billing module
   │     ├─ en/invoice.json
   │     └─ fr/invoice.json
   └─ crm/contacts/i18n/fr/contact.json
```

Every catalog contributes, and **catalogs sharing a locale and a namespace merge deeply**, so several
modules can each add their own keys to a shared `common` namespace. On a conflicting key the deeper
catalog wins, which makes the outcome the same on every machine and every build. `node_modules` and
dotted directories are never scanned: a dependency's translations are not yours.

## Loading translations

**1. The CLI plugin (recommended, true zero-config).** At build time it walks `app` for every `i18n`
directory and generates the wiring for you with plain imports, so it works on every target: a backend
service (Rollup), a browser SPA and SSR (Vite) alike. No `loadTranslations(...)` line is needed. Add it
to `stone.config`:

```ts
import { i18nCliPlugin } from '@stone-js/i18n/cli'

export default defineConfig({ plugins: [i18nCliPlugin()] })
```

`@stone-js/i18n` also declares a `stone.cliPlugin` contract, so the CLI can **auto-discover** it from
your direct dependencies (announced on every build). Opt out with `autoDiscoverPlugins: false`.

**Lazy by default, no FOUC.** Catalogs are lazy by default: only the active locale's catalog is
imported on demand (code-split per file), for a lighter payload. The kernel middleware awaits it
before the handler renders, so there is never a flash of untranslated keys. Pass `lazy: false` to
bundle every locale eagerly instead:

```ts
export default defineConfig({ plugins: [i18nCliPlugin({ lazy: false })] })
```

**When the convention does not fit.** Four options, from the least to the most explicit. You need none
of them for a conventional project:

| Option | Default | What it does |
|---|---|---|
| `root` | `'app'` | The directory walked for catalogs |
| `dirname` | `'i18n'` | The directory name that marks a catalog, for example `'locales'` |
| `dir` | -- | Scan exactly this one directory, no walk, for translations kept outside `root` |
| `pattern` | -- | Take the files from a glob instead of the walk, when nothing above fits |

```ts
// Catalogs named `locales/` instead of `i18n/`, anywhere under `src`
i18nCliPlugin({ root: 'src', dirname: 'locales' })

// Full control, for a layout no convention describes
i18nCliPlugin({ pattern: 'packages/*/translations/*/*.json' })
```

Whatever a `pattern` matches must still end in `<locale>/<namespace>.<ext>`: that tail is how the
runtime knows which locale and namespace a file carries.

**2. By hand.** Set `stone.i18n.resources` yourself. On Vite targets (SPA, SSR), `import.meta.glob`
autoloads them, isomorphic and tree-shaking:

```ts
// app/AppConfig.ts
import { defineConfig } from '@stone-js/core'
import { loadTranslations } from '@stone-js/i18n'

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.i18n.locales', ['en', 'fr'])
  blueprint.set(
    'stone.i18n.resources',
    loadTranslations(import.meta.glob('./i18n/**/*.{json,ts,js,yaml,yml}', { eager: true }))
  )
})
```

To fetch only the active locale on demand instead, hand the glob over without `eager`, as `loaders`
(the middleware awaits the active locale before the handler runs):

```ts
blueprint.set('stone.i18n.loaders', import.meta.glob('./i18n/**/*.{json,ts,js}'))
```

**Write the glob relative to the file that contains it** (`./i18n/...`, `../i18n/...`). A pattern that
starts with `/` is resolved against Vite's root, and Stone does not run every command from the same
one: `stone dev` serves from the generated `.stone` folder, where `'/app/i18n/**'` matches nothing and
every key silently comes back as itself, while `stone build` runs from the project folder, where the
same pattern works. A relative pattern behaves the same in both. The plugin has no such concern: it
writes real `import()` calls with paths relative to its own generated module.

> `defineConfig` takes a **function** (or an object carrying `configure`), never a configuration
> fragment: a fragment compiles, runs, and configures nothing. There used to be a `defineI18n`
> helper returning such a fragment; it was removed, because a module is enabled either by its
> decorator (`@I18n()`) or by its blueprint (`i18nBlueprint`), and configured with `blueprint.set`.

(For a plain backend service, prefer the plugin: it emits static imports rather than `import.meta.glob`,
which only Vite understands.)

## Usage

The request locale is resolved automatically and a request-bound translator is exposed on the event.

```ts
import { translatorFor } from '@stone-js/i18n'
import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/greet')
export class GreetController {
  @Get('/')
  greet (event) {
    const t = translatorFor(event)              // bound to the request locale (concurrency-safe)
    return {
      message: t.t('hello', { name: 'Ada' }),   // "Bonjour Ada !" for a fr request
      items: t.t('items', { count: 3 }),         // ICU pluralization
      price: t.currency(19.9, 'EUR'),            // "19,90 €"
      reach: t.compact(1_500_000)                // "1,5 M"
    }
  }
}
```

Or inject the service (`constructor ({ i18n })`) and bind a locale with `i18n.forLocale(locale)`.
On the frontend, switch the active locale with `await i18n.setLocale('fr')`.
The methods are bound to their instance, so they can be taken out of it: `const { t, number } = i18n`.

## Namespaces and structured values

A view usually reads from one or two namespaces, and a catalog often holds more than sentences: a FAQ,
a row of cards, a call to action. Three methods cover that, and every one is also available on the
request-bound translator, so no extra wiring is needed.

**`forNamespace(ns?)`** returns a translator whose `t`, `has`, `items` and `object` look in `ns` (a name, a list,
or nothing for the default namespace) when the call names none. It is the sibling of `forLocale`: same i18next instance, same locale binding, same
loaders, so it is cheap to create per request or per render and it never touches the shared instance.
A list is tried in order and **the first namespace that holds the key wins** (with the fallback locale
applied inside each namespace, exactly as `t('key', { ns: [...] })` does). An explicit `ns` in a call
still wins, and `forLocale` / `forNamespace` keep each other's binding, in either order.

```ts
const t = this.i18n.forNamespace(['landing', 'common'])

t('hero.title')                 // looked up in landing, then common
t('hero.title', { ns: 'seo' })  // an explicit ns wins
t('cart.items', { count: 3 })   // plurals work the same
```

**`items(key)`** reads a list stored in the catalog: an array, or an object keyed `0`, `1`, ... (read in
numeric order). It gives `[]` when the key is missing or holds anything else.

```jsonc
// app/i18n/en/faq.json
{ "items": [{ "q": "Is it free?", "a": "Yes." }, { "q": "Is it fast?", "a": "Yes." }] }
```

```ts
const faq = this.i18n.forNamespace('faq').items<{ q: string, a: string }>('items')
// [{ q: 'Is it free?', a: 'Yes.' }, { q: 'Is it fast?', a: 'Yes.' }]
```

**`object(key)`** reads an object stored in the catalog, and gives `{}` when the key is missing or holds
a sentence or a list.

```ts
// en/landing.json: { "hero": { "cta": { "label": "Start", "href": "/docs" } } }
const cta = this.i18n.forNamespace('landing').object<{ label: string, href: string }>('hero.cta')
```

Both resolve like `t`: the same fallback locale and the same namespace order, and a one-off
`{ ns, locale }` can be passed as the second argument. They are for structured catalog data: a missing
key is detected as missing (never returned as a list of characters), values come back as stored, and
**interpolation is not applied to nested values**, so a `{{name}}` inside one stays as written. The
structure is read from one locale as a whole: a French list is never completed entry by entry from the
English one. Use `t` for a sentence. (Not to be confused with `list(values)`, which formats an array of
strings as "a, b and c" with `Intl.ListFormat`.)

**Call it.** What `forNamespace` (and `forLocale`) hand back is callable: `t('hero.title')` is
`t.t('hero.title')`, and everything the service offers hangs off the same object (`t.items`, `t.object`,
`t.has`, `t.number`, `t.date`, `t.locale`, ...). So a class that took `{ i18n }` from the container has
one thing to remember, the service, and one verb to bind it:

```ts
@Page('/blog')
export class BlogPage {
  constructor ({ i18n }) { this.i18n = i18n }

  head () {
    const t = this.i18n.forNamespace(['blog', 'common'])

    return { title: t('meta.title'), description: t('meta.description') }
  }
}
```

The service itself is not callable on purpose: it is the manager, and a container treats a function value
as something to call. `forNamespace` is cheap (no copy of the catalogs), so call it per request or per render.
It is not React: a service, a page's `head()` or a component uses it the same way. Outside a class that has
the container (a handler given only the event), `translatorFor(event)` gives the request translator and
`localeFromEvent(event)` its locale.

### In a React view

A view has no constructor to inject into, so `@stone-js/i18n/react` gives it the same thing as a hook. It takes
the service from the container of the render in progress (on the server, the request's own) and binds the
namespaces, optional here as everywhere:

```tsx
import { useT } from '@stone-js/i18n/react'

export function Hero () {
  const t = useT('landing')                 // or useT(['landing', 'common']), or useT()

  return <h1>{t('hero.title')}</h1>
}
```

The translator is derived once per service, namespaces and locale, so a re-render allocates nothing and a locale
change hands the view a translator for the new locale. The hook lives in its own entry point: the main entry
point of the package stays UI-agnostic and never loads React. `react` and `@stone-js/use-react-core` (which
`@stone-js/use-react` and `@stone-js/use-react-native` both bring) are optional peers, needed only when you
import `@stone-js/i18n/react`.

## Locale resolution

Resolved in order (first match wins), each candidate negotiated against `locales` (`fr-CA` → `fr`):

1. a custom `resolver`,
2. a `:lang` **route param** (path-based locale) when `param` is set and the router is available (isomorphic),
3. custom headers `x-locale` → `x-lang` → `x-language`,
4. the `lang` query parameter,
5. the `locale` cookie,
6. the standard `Accept-Language` header,
7. the event's own locale, then `fallbackLocale`.

**Hostile or mistaken locales.** Without `locales`, any well-formed language tag is accepted as written (`fr-CA`, `zh-Hant-TW`). A candidate that is not a language tag (`xx_yy`, `!!!`, a very long text) is left out like an unsupported one: the next source is tried, then the default locale, and one `info` line says so. It never reaches the formatters, so `number()` and `date()` cannot throw on it.

**Caches.** When the locale may have been read from `Accept-Language` (the negotiation is on, `locales` is set, and the locale did not come from the route), the HTTP response carries `Vary: Accept-Language`, merged into any `Vary` it already has, so a shared cache (a CDN, a reverse proxy) keeps one copy of the page per language instead of serving the first caller's language to everyone. A path-based locale (`param`) does not need it: the URL already carries the language.

## Configure

Everything is optional (`stone.i18n.*`). Declaratively, hand the options to the decorator:

```ts
@I18n({ locale: 'en', locales: ['en', 'fr', 'pt-BR'], fallbackLocale: 'en' })
@StoneApp({ name: 'my-app' })
export class Application {}
```

Imperatively, **set each option on its own key**:

```ts
import { defineConfig } from '@stone-js/core'

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.i18n.locale', 'en')                       // active/default locale
  blueprint.set('stone.i18n.locales', ['en', 'fr', 'pt-BR'])     // supported (negotiated)
  blueprint.set('stone.i18n.fallbackLocale', 'en')
  blueprint.set('stone.i18n.defaultNamespace', 'translation')
  blueprint.set('stone.i18n.timeZone', 'America/New_York')       // default IANA zone for date formatting (per-call overridable)
  blueprint.set('stone.i18n.interpolation', { prefix: '{{', suffix: '}}', escapeValue: false })
  blueprint.set('stone.i18n.missing', 'key')                     // 'key' | 'empty' | (key, locale, ns) => string
  blueprint.set('stone.i18n.onMissingKey', (key, locale, ns) => console.warn(`[i18n] missing ${locale}/${ns}: ${key}`)) // dev aid
  // resolution:
  blueprint.set('stone.i18n.param', 'lang')                      // :lang route prefix (path-based)
  blueprint.set('stone.i18n.headers', ['x-locale', 'x-lang', 'x-language'])
  blueprint.set('stone.i18n.query', 'lang')                      // false to disable
  blueprint.set('stone.i18n.cookie', 'locale')                   // false to disable
  blueprint.set('stone.i18n.acceptLanguage', true)
})
```

Why one key at a time: at build time the plugin writes the catalogs it found into the same bucket
(`stone.i18n.resources`, or `stone.i18n.loaders` when lazy), and a configuration runs after that.
`blueprint.set('stone.i18n', { ... })` replaces the **whole** bucket, so the catalogs are gone and the
app renders raw keys without failing anywhere. `@I18n({ ... })` and `blueprint.add('stone.i18n', { ... })`
merge instead, but a merge concatenates lists, so set `locales` and `headers` with their own key.

## Formatting & everyday helpers

All locale-aware, all via native `Intl`:

| Method | Example (fr) |
|---|---|
| `t(key, { count, ...params })` | `t('items', { count: 3 })` -> `3 articles` |
| `forNamespace(ns?)` | `forNamespace(['landing', 'common'])('hero.title')` |
| `items(key, opts?)` | `items('faq.items')` -> the list stored in the catalog |
| `object(key, opts?)` | `object('hero.cta')` -> the object stored in the catalog |
| `number(v, opts?)` | `1 234,5` |
| `compact(v, opts?)` | `1 M` |
| `currency(v, code, opts?)` | `currency(19.9, 'EUR')` -> `19,90 €` |
| `percent(v, opts?)` | `percent(0.25)` -> `25 %` |
| `date(v, opts?)` | honours `timeZone` |
| `relativeTime(v, unit, opts?)` | `relativeTime(-3, 'day')` -> `il y a 3 jours` |
| `list(values, opts?)` | `a, b et c` |
| `dir(locale?)` | `'ltr'` / `'rtl'` (for `<html dir>`) |

## Frontend

The underlying i18next instance is bound in the container (`constructor ({ i18next })`) and available
as `i18n.raw`, so you can wire `react-i18next`, a language detector or any i18next plugin directly:

```ts
import { initReactI18next } from 'react-i18next'
import type { IContainer, IServiceProvider } from '@stone-js/core'

// A service provider boots after every provider has registered, so `i18next` is there to take.
export class ReactI18nextProvider implements IServiceProvider {
  constructor (private readonly container: IContainer) {}

  boot (): void {
    this.container.make<{ use: (plugin: unknown) => void }>('i18next').use(initReactI18next)
  }
}
```

Nothing in the process keeps a translator: the service is built with the container, for each event, so a plugin is
registered where the container is, as above, and a handler given only the event reads `translatorFor(event)`.
`translatorFor` throws when `SetLocaleMiddleware` did not run for the event, rather than answering in the language of
whichever request came last.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

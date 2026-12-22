---
name: stone-js-react
description: Use when writing or debugging React views with @stone-js/use-react in a JavaScript or TypeScript app: @Page and definePage, layouts and StoneOutlet, head() and the SEO contract (title, description, canonical, hreflang, htmlAttributes), StoneLink by route name, error pages and view guards, SSR, CSR and SSG builds, index.html and its tokens, env-js, lazy pages and stale chunks, a layout that keeps the first URL after a navigation, or testing a view.
---

# React views with @stone-js/use-react

A page is a route handler whose result is a React tree. The same page renders on the server (SSR, SSG) and in
the browser (CSR, hydration). Routing itself is in `stone-js-routing`, adapters in `stone-js-adapters`, build
commands in `stone-js-build-and-cli`, tests in general in `stone-js-testing`. The files `index.html`,
`client.ts`, the build outputs and `<!--env-js-->` are in `references/build-and-html.md`.

## The application class

Browser and server share one class. The adapters decide where it runs; `@UseReact()` turns pages into HTML.

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { UseReact } from '@stone-js/use-react'
import { Browser } from '@stone-js/browser-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@Browser()
@UseReact()
@NodeHttp({ default: true })
@StoneApp({ name: 'site' })
export class Application {}
```

The imperative twin (same result, no decorators):

```js
import { defineStoneReactApp } from '@stone-js/use-react'
import { routerBlueprint } from '@stone-js/router'
import { browserAdapterBlueprint } from '@stone-js/browser-adapter'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const Application = defineStoneReactApp({ name: 'site' }, [
  routerBlueprint,
  browserAdapterBlueprint,
  nodeHttpAdapterBlueprint
])
```

- Keep `@StoneApp(...)` on the line closest to the class. The others add to it.
- Put this class in a `.ts` file, never a `.tsx`. With lazy views (the default) the build refuses:
  `App-level configuration must live in a .ts file, not a .tsx file.` Pages and layouts are the `.tsx` files.
- A client-only app drops `@NodeHttp`. An app served from a function uses `@AwsLambdaHttp` in its place
  (see `stone-js-faas`). One code base, one list of decorators, whatever the build.

## Pages and layouts

A page has `render` and optionally `handle` (its loader, run on the server for SSR) and `head`. A layout has
`render` and optionally `head`; it must put `<StoneOutlet>` where the page goes.

```tsx
import { JSX } from 'react'
import { Page, PageLayout, StoneLink, StoneOutlet, PageRenderContext, PageLayoutRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

@PageLayout({ name: 'default' })
export class MainLayout {
  render ({ children }: PageLayoutRenderContext): JSX.Element {
    return <div><nav><StoneLink name='home'>Home</StoneLink></nav><StoneOutlet>{children}</StoneOutlet></div>
  }
}

@Page('/users/:id', { name: 'users.show' })
export class ShowUserPage {
  handle (event: ReactIncomingEvent): { id: string } {
    return { id: event.getParam('id', '') }
  }

  render ({ data }: PageRenderContext<{ id: string }>): JSX.Element {
    return <h1>User {data?.id}</h1>
  }
}

@Page('/', { name: 'home' })
export class HomePage {
  render (): JSX.Element { return <h1>Home</h1> }
}
```

The imperative twin uses the factory form. A page or layout is a class or a factory, never a bare function:

```jsx
import { definePage, definePageLayout, StoneLink, StoneOutlet } from '@stone-js/use-react'

export const MainLayout = () => ({
  render: ({ children }) => <div><nav><StoneLink name='home'>Home</StoneLink></nav><StoneOutlet>{children}</StoneOutlet></div>
})
export const MainLayoutBlueprint = definePageLayout(MainLayout, { name: 'default' })

export const ShowUserPage = () => ({
  handle: (event) => ({ id: event.getParam('id', '') }),
  render: ({ data }) => <h1>User {data?.id}</h1>
})
export const ShowUserPageBlueprint = definePage(ShowUserPage, { path: '/users/:id', name: 'users.show' })

export const HomePage = () => ({ render: () => <h1>Home</h1> })
export const HomePageBlueprint = definePage(HomePage, { path: '/', name: 'home' })
```

- A page without `layout` uses the layout named `default`. Name another with `@Page('/x', { layout: 'bare' })`.
- A page `render` receives `{ event, container, data, statusCode, error }`. A layout `render` receives
  `{ container, children }` and nothing else: no event, no data.
- `render` runs again on every navigation and on the server on every request. Keep it free of side effects.

## The head and the SEO contract

`head()` returns a plain object, from the page and from the layout. The page wins on every conflict, the
layout is the base.

```tsx
import { JSX } from 'react'
import { Page, PageLayout, StoneOutlet, HeadContext, PageLayoutRenderContext } from '@stone-js/use-react'

@PageLayout({ name: 'site' })
export class SiteLayout {
  head (): HeadContext {
    return {
      titleTemplate: '%s | Site',
      description: 'Default description',
      metas: [{ property: 'og:site_name', content: 'Site' }]
    }
  }

  render ({ children }: PageLayoutRenderContext): JSX.Element { return <StoneOutlet>{children}</StoneOutlet> }
}

@Page('/about', { name: 'about', layout: 'site' })
export class AboutPage {
  head (): HeadContext {
    return {
      title: 'About',
      links: [
        { rel: 'canonical', href: 'https://example.test/about' },
        { rel: 'alternate', hreflang: 'fr', href: 'https://example.test/fr/about' }
      ],
      htmlAttributes: { lang: 'fr' }
    }
  }

  render (): JSX.Element { return <p>about</p> }
}
```

Rendered on the server, measured:

- `<title>About | Site</title>`, the layout's description and `og:site_name`, the `canonical` and the
  `alternate` links, and `<html lang="fr">`.
- A page that gives no `title` leaves the shell's own `<title>` untouched (`Loading` in the example of
  `references/build-and-html.md`). A title is replaced in place, never inserted: the shell needs a `<title>`.
- `htmlAttributes` and `bodyAttributes` set attributes on `<html>` and `<body>`. If the shell already has
  `lang="en"`, the result is `<html lang="en" lang="en">`. Write `<html>` without `lang` in `index.html` and
  let the page, or the layout, say it. The shell the build writes when you have no `index.html` has `lang="en"`.
- In the browser the same head is applied to the document on each navigation.
- `titleTemplate` only applies when a page sets a `title`.

## What a page and a layout see after a navigation

In the browser the first event mounts the whole tree. Later events replace only what is inside
`<StoneOutlet>`. The layout is not rendered again and the Stone context (event, data, container) is the one of
the first event. Measured on five events (`/home`, `/items/1`, `/items/2`, `/home`, `/nope`):

| Where | Fresh on each navigation | Stuck on the first event |
|---|---|---|
| Page `render` props | `event`, `data`, `statusCode`, `error` | |
| Page hooks | | `useEvent()`, `useData()` (they report `/home`) |
| Layout | `useRoute()` (path and `params`), `StoneLink` with a `name` | `useEvent()` |
| Container | one object for the life of the tab | |

- In a page, read `props.event` and `props.data`. Calling `useEvent()` or `useData()` in a page rendered after
  the first navigation returns the first page's values. A component below the page that needs them gets them
  as props from the page.
- In a layout, read the current route from `useRoute()`. It re-renders on every navigation.
  Do not copy `window.location` into state to work around `useEvent()`.
- Providers: `register()` runs once, `boot()` runs on every event (1, 2, 3, 4, 5 over the five events above).
  A `singleton: true` service is built once and lives until the tab closes. On a server or a function the
  container is rebuilt per event; in the browser it is not, so a value cached in a service stays between pages.

## Links

```tsx
import { StoneLink } from '@stone-js/use-react'

export const Menu = () => (
  <nav>
    <StoneLink name='home'>Home</StoneLink>
    <StoneLink name='users.show' params={{ id: 7 }} query={{ tab: 'posts' }}>User 7</StoneLink>
    <StoneLink href='https://example.test/docs' external>Docs</StoneLink>
  </nav>
)
```

- `name` (and `params`, `query`, `hash`) is the form to use: the router builds the path, so a renamed path
  cannot leave a stale link. A link whose route is the current route gets `class="selected"` and
  `aria-current="page"`, and that stays correct across navigations.
- `to` takes a PATH, not a route name: `to='about'` renders `href="about"`.
- `href` without `name` or `to` is a plain anchor: the browser reloads the page. Keep it for external addresses.
  Its "current" mark compares with the first event's pathname, so it stays selected after you navigate away.
- A `name` no route has renders `href="#"` and logs a warning. The default logger level is `error`, so nothing
  shows until the app sets `@StoneApp({ logger: { level: 'warn' } })`.
- The link sets `aria-current` itself (to `ariaCurrentValue`, `page` by default): a value you pass as
  `aria-current` is ignored, current or not.

## Error pages and guards

An error page is matched by the NAME of the error (`error.name`). List every class that should reach it.

```tsx
import { JSX } from 'react'
import { RouteNotFoundError } from '@stone-js/router'
import { ErrorPage, PageStatus, ReactIncomingEvent, ErrorPageRenderContext, HeadContext } from '@stone-js/use-react'

@ErrorPage({ error: ['RouteNotFoundError'], layout: 'default' })
export class NotFoundPage {
  @PageStatus(404)
  handle (_error: RouteNotFoundError, event: ReactIncomingEvent): { message: string } {
    return { message: `No page at ${event.pathname}` }
  }

  head (): HeadContext { return { title: 'Not found' } }

  render ({ statusCode, data }: ErrorPageRenderContext): JSX.Element {
    return <p>{statusCode}: {data?.message}</p>
  }
}

@ErrorPage({ error: 'default' })
export class FailurePage {
  @PageStatus(500)
  handle (error: Error): { message: string } { return { message: error.message } }

  render ({ statusCode, data }: ErrorPageRenderContext): JSX.Element { return <p>failed {statusCode} {data?.message}</p> }
}
```

The imperative twin is `defineErrorPage(factory, { error: [...], layout })`. Without `@PageStatus` the page has the
status of the error.

- `error: 'default'` does not catch `RouteNotFoundError` on a server: a missing route there falls to the built-in
  page (`An error occured`, shell title untouched). Add a page that names `RouteNotFoundError`.
- An error page without `layout` renders without a layout.
- A guard is a route middleware. It throws an error the error page names, or returns a redirect:

```tsx
import { JSX } from 'react'
import { Page, ErrorPage, PageStatus, ErrorPageRenderContext } from '@stone-js/use-react'
import { RedirectResponse } from '@stone-js/http-core'

export class AuthRequired extends Error {
  constructor () {
    super('sign in first')
    this.name = 'AuthRequired'
  }
}

export class RequireSession {
  handle (event: any, next: (event: any) => unknown): unknown {
    if (event.getHeader('x-session') === undefined) { throw new AuthRequired() }
    return next(event)
  }
}

export class SendToLogin {
  handle (event: any, next: (event: any) => unknown): unknown {
    return event.getHeader('x-session') === undefined ? RedirectResponse.to('/login') : next(event)
  }
}

@Page('/account', { name: 'account', middleware: [RequireSession] })
export class AccountPage { render (): JSX.Element { return <p>account</p> } }

@Page('/billing', { name: 'billing', middleware: [SendToLogin] })
export class BillingPage { render (): JSX.Element { return <p>billing</p> } }

@ErrorPage({ error: ['AuthRequired'] })
export class DeniedPage {
  @PageStatus(401)
  handle (error: AuthRequired): { message: string } { return { message: error.message } }

  render ({ statusCode, data }: ErrorPageRenderContext): JSX.Element { return <p>denied {statusCode} {data?.message}</p> }
}
```

Without a session, `/account` answers `401` with the `DeniedPage`, and `/billing` answers `302` with
`Location: /login`. Set `this.name` in an error class: a minifier renames classes, and the error page is
matched by `error.name`. Rules about who may do what belong to `stone-js-auth`; this is only how a refusal
becomes a page.

## Render modes

`stone build` builds the client (CSR). `stone build --rendering ssr` (or `--ssr`) adds `dist/server.mjs`, a
server that renders every request and serves `dist/`. `stone build --ssg` pre-renders the routes it finds in
your pages to `dist/<path>/index.html`. All three need the same code. Details, outputs and the tokens of
`index.html` are in `references/build-and-html.md`.

## Lazy pages and stale chunks

Pages are lazy by default: each is its own chunk, loaded on the first visit to its route. After a deployment,
a tab opened before it asks for a chunk that no longer exists and the import fails
(`Failed to fetch dynamically imported module`). `resolveLazyComponent` does not retry. The build's client bundle
dispatches a cancelable `vite:preloadError` event on `window` before it rethrows. Reload once from a custom
`client.ts` (see the reference), importing a file kept OUTSIDE `app/`, here `support/staleChunkGuard.ts`: the
server entry imports everything under `app/` too, and a module that touches `window` when it loads stops the
server at start with `ReferenceError: window is not defined`.

```ts
const KEY = 'stone:reloaded-for-stale-chunk'

window.addEventListener('vite:preloadError', (event) => {
  if (window.sessionStorage.getItem(KEY) !== null) { return }
  window.sessionStorage.setItem(KEY, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

window.setTimeout(() => window.sessionStorage.removeItem(KEY), 10_000)
```

The flag allows one reload per ten seconds, so a chunk that is really gone does not reload in a loop: the second
failure goes to the error page.

## Test a view

`@stone-js/testing` renders on the server path. `createTestApp()` plus an event gives the page as a string:

```ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('renders the about page with its head', async () => {
  const app = await createTestApp()
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/about' }))

  expect(response.statusCode).toBe(200)
  expect(response.html()).toContain('<title>About | Site</title>')
})
```

- There is no DOM, no click, no navigation in that response: `html()` is a string. Query it with a parser.
  Without `htmlTemplateContent` the renderer writes a minimal shell and warns once on stderr (expected in a test).
- To click and navigate, run the browser app under jsdom. `@stone-js/use-react` has a `browser` entry that a
  default Vitest does not pick (without it the page never renders and nothing says why). This config does:

```ts
import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics,
  resolve: { conditions: ['browser'] },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/dom/**/*.spec.tsx'],
    server: { deps: { inline: [/@stone-js\//] } }
  }
})
```

  Run it with `pnpm exec vitest run -c vitest.dom.config.ts`. A test sets `document.body.innerHTML = '<div id="root"></div>'`,
  calls `window.history.pushState({}, '', '/home')`, then `await stoneApp({ modules }).run()`, waits a few
  hundred milliseconds for React, and clicks `<a>` elements. jsdom prints `Not implemented: Window's scrollTo()`
  on each navigation; it is harmless. Decorator semantics under Vitest are explained in `stone-js-testing`.

## Pitfalls

- A page is blank in a test and nothing is logged. Cause: Vitest loaded the server build of `@stone-js/use-react`,
  which has no browser rendering. Fix: the config above.
- `<html lang="en" lang="en">`. Cause: `htmlAttributes.lang` on a shell that already has `lang`. Fix: no `lang`
  in `index.html`.
- A layout shows the first URL. Cause: the layout is never re-rendered with a new event. Fix: `useRoute()`.
- `useData()` in a page returns the first page's data after a navigation. Fix: `props.data`.
- A server-rendered 404 shows `An error occured`. Cause: only `error: 'default'` was declared. Fix: an error page
  that lists `RouteNotFoundError`.
- A highlighted menu item that stays highlighted. Cause: `StoneLink href=...`. Fix: `name`.
- `Could not resolve "./support/x" from ".stone/tmp/index.ts"`. Cause: your `client.ts` is copied to `.stone/tmp`,
  so relative imports break. Fix: a `package.json` `imports` alias (`"#x": "./support/x.ts"`). See the reference.
- `ReferenceError: window is not defined` when `dist/server.mjs` starts. Cause: a browser-only module under `app/`,
  which the server entry imports as well. Fix: keep it outside `app/` and import it from `client.ts`.
- The SSR build fails with a syntax error in `.stone/tmp/template.mjs`. Cause: a backtick, a backslash or `${`
  in `index.html`. Fix: remove it. See the reference.

## Known limits

- Not replayed: what a real browser shows when a lazy chunk is gone, the `vite:preloadError` guard in a real
  browser (the event exists in the built bundle, the guard is only exercised with a stubbed `reload`), view
  transitions and scroll restoration (jsdom has neither), hydration of a server-rendered page, a guard that
  redirects in the browser rather than on the server, `stone dev`.
- Two defects on the code, taught around above and reported: `useEvent()` and `useData()` in a page after the
  first navigation, and the doubled `lang`. Re-read this skill when they are fixed.

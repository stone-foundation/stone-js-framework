# Stone.js - Use React

[![npm license](https://img.shields.io/npm/l/@stone-js/use-react)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/use-react)](https://www.npmjs.com/package/@stone-js/use-react)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/use-react)](https://www.npmjs.com/package/@stone-js/use-react)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

React integration for Stone.js, universal rendering, SSR hydration, layouts, pages, snapshots, head management, and more.

---

## Overview

**`@stone-js/use-react`** connects the Stone.js Continuum Architecture to the React ecosystem.

It provides:

- Universal rendering for **SSR** and **SPA**
- Powerful `Page` and `Layout` components with optional decorators
- A smart `Snapshot` system to sync server/client state seamlessly
- Dynamic `<StoneLink>`, `<StoneClient>`, and `<StoneServer>` rendering
- Integration hooks for popular tools and design systems

Use it to build fully reactive apps that run everywhere, Node.js, the browser, or serverless platforms, without giving up fine-grained control over context and rendering strategy.

## Installation

```bash
npm install @stone-js/use-react
```

> [!IMPORTANT]
> This package is **pure ESM**. Make sure your `package.json` includes `"type": "module"` or configure your bundler accordingly.

## Usage

This package is designed to be used inside a Stone.js app and integrates deeply with its lifecycle, adapter system, and blueprint configuration.

You can define Pages and Layouts:

```ts
import { Page } from '@stone-js/use-react'

@Page('/about')
export class AboutPage {
  render() {
    return <div>About Stone.js</div>
  }
}
```

You can hydrate data with snapshots:

```ts
import { Service } from '@stone-js/core'
import { Snapshot } from '@stone-js/use-react'

@Service({ alias: 'userService' })
export class UserService {
  @Snapshot()
  showProfile() {
    return { name: 'John Doe' }
  }
}
```

`@Snapshot()` writes into the snapshot of the event the service was built for, so two pages rendering at the same moment never share one. The service has to be one the container builds (a class registered with `@Service`/`@Stone`, or reached through a handler): a class made with `new` has no event, and its method simply runs.

You can render elements conditionally:

```tsx
<StoneClient>Visible on client</StoneClient>
<StoneServer>Visible on server</StoneServer>
```

And much more.

### Keeping server-only code out of the browser bundle

The modules listed in `stone.builder.browser.excludedModules` are removed from the browser build,
and so is the code that uses what they exported. Every form of import goes: default, named,
aliased (`import { A as B }` rewrites `B`, the name your file uses), namespace, side-effect
(`import 'module'`), and the dynamic `import('module')` with whatever is chained to it (`.then(...)`,
`.catch(...)`). An `import type` is left alone: it is erased with the types before the bundler sees it.

What is left of a removed name is rewritten as the syntax tree reads it, not as a pattern over the text:

- A call, `new`, a member access or a plain use becomes `{}`. A removed call that starts a statement takes
  the chain hung on it, so `proc\n  .on('exit', f)` becomes `{}` and the file still parses.
- A type that names a removed import (`Next<A, B>`, `x: Removed`) becomes `{}`, and a removed name is
  dropped from an `implements` clause.
- A property, a member, an object key or a label that happens to be named like an import (`path.join()`
  with `join` imported from `node:path`) is not a use of it and is not touched, and neither is a name that a
  parameter, a variable or a function declares again in a scope around it.
- `export { A } from 'module'` and the export of a removed name become `export const A = {}`, so what
  imports them still builds. `export * from 'module'` is dropped.

Only code is rewritten. A string, a template, a comment or JSX text that merely names a removed
identifier is left as it is, so a documentation page can still show `Http.get()` in a sample. A JSX
tag of a removed module (`<Removed />`) is left as it is. A file that does not parse, or whose rewrite
would not, is left untouched, with a warning.

## Testing a view

`@stone-js/use-react/testing` mounts a component under the context a page gets in the application: the real container, the real router, the real event, and the view providers the application registered. `useContainer()`, `useRouter()`, `useRoute()`, `useEvent()`, `useData()`, `useService()` and `<StoneLink>` behave as they do in production, so a view is tested without a stand-in for any of them.

```bash
npm install --save-dev @stone-js/testing @testing-library/react @testing-library/dom
```

```tsx
import { screen } from '@testing-library/react'
import { StoneLink, useData, useService } from '@stone-js/use-react'
import { renderPage } from '@stone-js/use-react/testing'

const Note = () => {
  const note = useData<{ title: string }>()
  const clock = useService<{ today: () => string }>('clock')

  return (
    <article>
      <h1>{note?.title}</h1>
      <time>{clock.today()}</time>
      <StoneLink name='notes.index'>All notes</StoneLink>
    </article>
  )
}

it('shows the note, and links back to the list', async () => {
  await renderPage(<Note />, {
    url: '/notes/1',
    data: { title: 'Hello' },
    bindings: { clock: { today: () => '2026-12-22' } }
  })

  expect(screen.getByRole('heading').textContent).toBe('Hello')
  expect(screen.getByRole('link').getAttribute('href')).toBe('/notes')
})
```

`renderPage(element, options)` boots your application in memory with `createTestApp` (modules discovered from `app/`), dispatches `url` through it, then mounts the element. It resolves with what Testing Library's `render` returns, and nothing else: there is no assertion, matcher or snapshot format here, query the result with Testing Library.

| Option | Default | What it does |
|---|---|---|
| `url` | `/` | The address the application is at: the router matches it, so `useRoute()` and the current-link highlight answer for it |
| `data` | none | What `useData()` returns, the data the route's loader would have produced |
| `bindings` | none | Services to substitute in the container, by alias |
| `modules`, `appDir`, `pattern`, `envFile`, `blueprint` | as `createTestApp` | Which application to boot, and what to force in its blueprint |
| `platform` | the browser | The context to run the application as |

Two things to know:

- **The route's own handler runs.** Dispatching `url` runs that route's loader too, with your `bindings`. Bind what it needs, or pick an address that has no handler.
- **A page is linkable by name only if it has one.** `<StoneLink name='notes.index'>` and `router.generate({ name })` answer for the routes your application declared, and a page declared without a `name` has none to answer to. Give it one (the `name` option of `@Page` and `definePage`).

The test needs a DOM. With `stone test`, set it in `stone.config.mjs`; a plain Vitest project sets `environment` in its own config:

```js
// stone.config.mjs
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  test: { vitest: { environment: 'jsdom' } }
})
```

To test a whole route, the HTML it answers rather than one view, boot it with `createTestApp()` from `@stone-js/testing` and read `response.html()`.

## Learn More

This package is part of the Stone.js ecosystem, a modern JavaScript framework built around the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

* [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md)
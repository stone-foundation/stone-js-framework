# Testing a view

## Server-rendered pages

`createTestApp()` plus an event gives the page as a string:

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
- Without `stone.useReact.htmlTemplateContent` the renderer writes a minimal shell and warns once on stderr (expected
  in a test). The shell has `<html lang="en">` and an empty `<title>`. To test with your own, pass it:
  `createTestApp({ blueprint: { stone: { useReact: { htmlTemplateContent } } } })`.
- Headers and a guard: `makeIncomingHttpEvent({ url: '/account', headers: { 'x-session': '1' } })`. A redirect is a
  response with `statusCode` `302` and `response.getHeader('location')`.
- An error page is asked for by asking for what fails: a URL no route has, or a page whose `handle` throws.

## A DOM test

`@stone-js/use-react` has a `browser` entry that a default Vitest does not pick: it loads the server build, which has
no browser rendering. This config picks it:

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
calls `window.history.pushState({}, '', '/home')`, then `await stoneApp({ modules }).run()`, waits a few hundred
milliseconds for React, and clicks `<a>` elements. jsdom prints `Not implemented: Window's scrollTo()` on each
navigation; it is harmless. Without the `browser` condition the same test finds an empty `#root`.

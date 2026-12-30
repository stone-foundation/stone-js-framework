# Builds, index.html and the entry files

Everything here was replayed with the CLI on a small project (two pages, `@Browser` and `@NodeHttp`, lazy views).
Commands are those of `stone-js-build-and-cli`; this file is what the React build does with your files.

## The three render modes

| Command | What it writes | What serves it |
|---|---|---|
| `stone build` (or `--rendering csr`) | `dist/index.html`, `dist/assets/*`, `dist/env/*` | any static host |
| `stone build --rendering ssr` (or `--ssr`) | the same plus `dist/server.mjs` and `dist/assets/server-vendor-*.mjs` | `node dist/server.mjs` |
| `stone build --ssg` | the same as SSR plus `dist/<route>/index.html` for each route found | static host, or the server |

- The client part is built first, then the server part. A build takes a few seconds.
- SSG derives its routes from your scanned pages: no list to write. The output says
  `Pre-rendered 2 route(s) to static HTML.`
- Files of `public/` are copied to `dist/` (a `public/robots.txt` answers `200` from the SSR server).
- `dist/server.mjs` serves `dist/` itself, found from its own location, so the working directory does not matter.
  Its port and host come from the adapter (`PORT`, `HOST`; see `stone-js-adapters`).

## index.html

The file at the root of the project is the shell of every page. It is optional: without it the build writes
one with `<html lang="en">` and `<title>Stone.js + React</title>`. Write it with these markers:

```html
<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>Loading</title>
    <!--main-css-->
    <!--env-js-->
    <!--app-head-->
  </head>
  <body>
    <div id="root"><!--app-html--></div>
    <!--main-js-->
  </body>
</html>
```

| Marker | What it becomes | When |
|---|---|---|
| `<!--main-js-->` | the client entry `<script type="module" ...>` (Vite fingerprints it) | build |
| `<!--main-css-->` | a stylesheet link to `assets/css/index.css` (the key `stone.builder.input.mainCSS` changes the file) | build |
| `<!--env-js-->` | `<script src="/env/environments.js"></script>`, or nothing when no default public environment exists | build, and in the server's template |
| `<!--app-head-->` | stays in the file; the server writes the snapshot script just before it | each SSR request |
| `<!--app-html-->` | stays in the file; the server writes the rendered page just before it | each SSR request |

- `<title>`: the page's `head()` title replaces the text of this element. A page without a title keeps it.
- `<html>` takes no `lang` (see "The head" in `SKILL.md`).
- The server rendering a page writes `<script id="__STONE_SNAPSHOT__" type="application/json">` with the data of
  the page, so the browser hydrates without asking again.
- `index.html` is a document, and the server serves it as written. On 0.8.20 the SSR build pasted it between
  two backticks in `.stone/tmp/template.mjs`, so a backtick or a backslash in it stopped the server at start with a
  `SyntaxError`, and a `${...}` was evaluated and served as its result (`total: ${1 + 1}` came out as `total: 2`).
  The build now writes the document as a string, so those characters are ordinary text. The placeholders of the
  shell are the HTML comments (`<!--app-html-->`, `<!--app-head-->`), never `${...}`.

## Public environment: `<!--env-js-->` and `environments.js`

Browser code cannot read `process.env`. The build writes the public variables to `dist/env/environments.js`, which
sets `window.process.env`, and `<!--env-js-->` loads it before the client entry. Declare which file feeds it in
`stone.config.mjs`:

```js
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  dotenv: {
    public: { default: { path: ['.env.public'], default: true } }
  }
})
```

With `PUBLIC_API_URL=https://api.example.test` in `.env.public`, `dist/env/environments.js` assigns it to
`window.process.env.PUBLIC_API_URL`, and the SSR server serves `/env/environments.js`. Without a `default: true`
entry the marker is removed from `dist/index.html` and from the server's pages (both replayed). Only put values
that are meant to be public in that file: it is served to every visitor.

## client.ts and server.ts

The build writes an entry for the client and one for the server from a template. To change one, put a file
with the same name at the project root: `client.ts` (`client.mjs` for a JavaScript project) and `server.ts`
(`server.mjs`). The CLI copies it to `.stone/tmp/index.ts` and `.stone/tmp/server.ts` and replaces markers in it:

| Marker | Replaced by |
|---|---|
| `%pattern%` | the glob of your modules, relative to `.stone/tmp` |
| `// %concat%` | `.concat(Object.values(pages))` when views are lazy, otherwise nothing |
| `// %blueprint%` (server only) | the statements that set the template and the static root |
| `'%printUrls%'` (server only) | `true` or `false` |

Start from the generated template (the build writes it to `.stone/tmp/` and removes it afterwards; the `stubs`
of `@stone-js/use-react/cli` hold the same text) and add to it, never replace it. A client entry that loads a
guard first:

```ts
import '#stale-chunk-guard'
import { stoneApp } from '@stone-js/core'

// @ts-ignore
const rawModules = import.meta.glob('%pattern%', { eager: true })
const modules = Object
  .values(rawModules)
  // @ts-ignore
  .flatMap(Object.values)
  // %concat%

export const stone = stoneApp({ modules }).run()
```

A server entry that announces itself on start:

```ts
import { stoneApp } from '@stone-js/core'

// @ts-ignore
const rawModules = import.meta.glob('%pattern%', { eager: true })
const modules = Object
  .values(rawModules)
  // @ts-ignore
  .flatMap(Object.values)
  // %concat%

console.info('site starting')

export const stone = await stoneApp({ modules })
  .configure({
    afterConfigure (blueprint) {
      blueprint.setIf('stone.adapter.printUrls', '%printUrls%')
      // %blueprint%
    }
  })
  .run()
```

Because the file is copied, a relative import runs from `.stone/tmp`: `import './support/staleChunkGuard'` fails
the client build with `Could not resolve "./support/staleChunkGuard" from ".stone/tmp/index.ts"`. Give the module
an alias in `package.json` and import the alias (replayed: the module is in the client bundle):

```json
{ "imports": { "#stale-chunk-guard": "./support/staleChunkGuard.ts" } }
```

Both entries import every module under `app/` (the glob `app/**/*.{ts,tsx,js,jsx,mjs}`; the key
`stone.builder.input.all` changes it). Code that needs a browser, like the guard, stays outside `app/`. Put it
under `app/` and the server stops at start with `ReferenceError: window is not defined` (replayed: an SSG
build reports that the server "exited without exposing an HTTP endpoint").

## Serving a build

- The server answers a static file only when the path of `dist/` has no dot-prefixed folder in it. Under
  `/home/user/.apps/site/dist` or a worktree under `.claude/`, every asset answers `404` with a body that is cut
  short and `Not Found` in the log, and the page loads without its script. The file server refuses any path segment
  that starts with a dot. Deploy to a path without one (a container's `/app` is fine).
- A missing static file such as `/favicon.svg` falls to the router and answers `404` with the error page.

---
name: stone-js-build-and-cli
description: Explains the Stone.js command line (stone build, dev, preview, test, mcp, init, cache-clear, export, typings), the stone.config.mjs file and its flat keys, what the .stone folder holds and when it is erased, how a server build runs in two Rollup passes and what stays external, the entry file copied into .stone/tmp that cannot import relative files, the CLI plugin system, and how to check that a built bundle starts. Load when a build fails or a bundle crashes at start, when configuring the builder, when writing a custom server entry or a CLI plugin, or when deciding what a deployment needs installed.
---

# Build and the command line

The CLI (`@stone-js/cli`, the `stone` binary) builds every kind of Stone.js project. This skill covers
the **server** (Node, Lambda) build and the commands common to every target. The browser and React
build is in `stone-js-react`.

## Commands

| Command | Does |
|---|---|
| `stone build [target]` (`prod`) | Production build to `dist/` |
| `stone dev [target]` (`serve`) | Dev server that rebuilds and restarts on a change |
| `stone preview [file]` | Runs a built file (`stone preview dist/server.mjs`) |
| `stone test [filters..]` | Vitest with the right settings (`stone-js-testing`) |
| `stone mcp` | Starts an MCP server over stdio for a coding agent: framework knowledge, your application, these skills (`@stone-js/mcp-dev`) |
| `stone init [name]` | Creates an application from a starter template |
| `stone cache-clear` (`cc`) | Empties `.stone/` |
| `stone export [app\|console\|rollup\|vite]` | Exports a configuration |
| `stone typings [-w]` | Type-checks the project, in watch mode with `-w` |

`stone build` takes `-r csr|ssr|ssg`, `--ssg`, `-l` (lazy), `-i` (imperative) and `--lang`; the
defaults come from `stone.config.mjs`. A server application builds with no flag. The server reads the
port from the environment: `PORT=3000 stone dev`.

## `stone.config.mjs`

The file is optional. Its default export is a **flat** set of builder keys:

```js
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  output: 'api.mjs', // the file written to dist/ (default server.mjs)
  lazy: true, // the default: pages, layouts and error pages load on demand
  public: 'public', // served and copied verbatim (the default)
  server: { printUrls: false } // start without printing the Local and Network lines
})
```

- Keys are **flat**. `defineBuilderConfig({ builder: { output: 'x.mjs' } })` is silently ignored and
  the build writes the default file. They are the `stone.builder.*` keys of the Blueprint.
- Other keys: `rendering` (`csr`, `ssr`, `ssg`), `imperative`, `ssg.routes` and `ssg.params`,
  `input` (which files count as modules), `browser.excludedModules`, `watcher.ignored`, `assets`,
  and `rollup` and `vite` to pass options through to the bundlers.
- Behaviour that is on by default (lazy loading, plugin discovery) is switched off here, not enabled.

## What a build does

```
app/**  ──pass 1: Rollup + Babel──▶  .stone/tmp/modules.mjs
server.mjs (yours, or a generated one)  ──copied──▶  .stone/tmp/server.mjs
.stone/tmp/server.mjs  ──pass 2: Rollup──▶  dist/server.mjs
```

1. **Pass 1** compiles everything under `app/` (JavaScript and TypeScript, TC39 2023-11 decorators) into one module
   list, `.stone/tmp/modules.mjs`. `dependencies` stay external in this pass.
2. The **entry** is copied into `.stone/tmp/`. With no `server.mjs` at the project root, a generated one is
   used:

   ```js
   import { stoneApp } from '@stone-js/core'
   import * as rawModules from './modules.mjs'

   const modules = Object.values(rawModules)
     // %concat%

   export const stone = await stoneApp({ modules })
     .configure((blueprint) => {
       // %blueprint%
     })
     .run()
   ```

   A project may ship its own `server.mjs` at the root; it replaces the generated one and keeps the two
   marker comments if plugins must inject into it. It is **copied**, so it runs from `.stone/tmp/`:
   **a relative import fails** (`RollupError: Could not resolve "./helper.mjs" from
   ".stone/tmp/server.mjs"`). Use a package.json `imports` alias (`"#helper": "./helper.mjs"`, then
   `import '#helper'`), or move the code under `app/`.
3. **Pass 2** bundles the entry into a single file, `dist/server.mjs`, with `dependencies` **bundled in**.
   The file starts with `export const stone = await ...`: the application boots at import, top-level
   `await` and all.

### What stays external in `dist/server.mjs`

- Node built-ins.
- The `peerDependencies` and `optionalDependencies` of **your** `package.json` (the bundler's default).
- The **optional peers of `@stone-js/*` packages that you did not install**: `ioredis`, `ws`, the cloud SDKs,
  `js-yaml`. Those packages import them lazily, so an application pays only for the driver it uses.

A missing external fails **when the code path is first used**, not at start. Drivers load their client
with a dynamic `import()` on first use and throw, for instance, `The Redis store requires "ioredis".
Install it: npm i ioredis`. The same message is thrown for **any** failure of that import (the original
cause is dropped), so when the package is installed and the message still appears, import it from the
bundle's own folder to see the real error. A bundle that starts fine can still fail on the first
request that needs a driver: install what you use, and exercise it before shipping.

### Verify a bundle starts

A green build proves the sources compile, not that the artifact runs. Start it on a free port and ask it
a question, in CI as well:

```bash
pnpm stone build
PORT=38417 node dist/server.mjs   # prints the Local and Network URLs
curl -i http://127.0.0.1:38417/tasks   # any route your application serves
```

`PORT` is honoured; when it is set the server listens on all interfaces unless `HOST` says otherwise.
Stop the process you started, by its pid.

## The `.stone/` folder

`.stone/` is generated, never edited, and belongs in `.gitignore`.

| Path | Written by | Removed |
|---|---|---|
| `.stone/tmp/` | `stone build` | at the end of a **successful** build; a failed build leaves it behind |
| `.stone/modules.mjs`, `server.mjs`, `app-context.json` | `stone dev` | `stone cache-clear` |
| `.stone/plugins/` | CLI plugins | **emptied at the start of every run** |
| `dist/` | `stone build` | rewritten by the next build |

Anything a plugin or a script writes must go to `.stone/plugins/`: `.stone/tmp/` is deleted by a build.
If a build misbehaves after an earlier failure, run `stone cache-clear` before looking further.

## Dev server

`stone dev` builds once, serves, and watches `app/`: a changed or added handler file rebuilds and
restarts the server (`app/ExtraController.ts changed - rebuilding`, then `Rebuilt . server restarted`),
and the new route answers without a manual restart. The build is written to `.stone/`.

## CLI plugins

A plugin lets a module take part in the build (i18n catalogs, OpenAPI generation, MCP files) without the
application configuring anything:

- First-party `@stone-js/*` plugins that are direct dependencies are **auto-discovered**, and the build
  prints `plugin @stone-js/mcp-dev (auto-discovered from @stone-js/mcp-dev)`. Set
  `autoDiscoverPlugins: false` to load none implicitly.
- Any other plugin is listed explicitly: `plugins: [myPlugin()]` in `stone.config.mjs`.
- A plugin is a plain object with a `name` and up to three moments: `blueprintMiddleware` (read or
  change `stone.builder.*` before any command), `onPrepare` (build and dev: write files under
  `.stone/plugins/`, contribute modules with `addModule` or startup statements with `addBlueprint`) and
  `onBundle` (just before the bundler runs). The entry's `// %concat%` and `// %blueprint%` markers are
  where `addModule` and `addBlueprint` land.

## Failure guide

| Symptom | Look at |
|---|---|
| `RollupError: Could not resolve "./x" from ".stone/tmp/server.mjs"` | a relative import in the root entry: use an `imports` alias |
| Build writes `dist/server.mjs` though `output` is set | the key is nested under `builder`: make it flat |
| `requires "<package>". Install it` at the first request | a lazily imported optional peer: install it |
| Odd errors after a failed build | `.stone/tmp` is left behind: `stone cache-clear` |
| Bundle starts locally, fails on the host | something external is not installed there: run the bundle where it will run |

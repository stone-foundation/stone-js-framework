# Changelog

## 0.8.20

### Patch Changes

- 998a38c: fix(deps): the dependencies that shipped with known advisories are raised

  Advisories have been published against versions that the packages and the lockfiles pinned. The ones
  that reach an application or a developer's machine through a published package are fixed here.

  - **`@stone-js/cli`**: `simple-git` 3 to 4 (critical: the unsafe-operation guard did not block every
    way of running a command through Git configuration), `vite` to 6.4.6 (critical: the development
    server could be reached over the network and made to run code), `cross-spawn` to 7.1.1 and `glob`
    to 15. `simple-git` 4 no longer has a default export, so the CLI imports `{ simpleGit }`; the
    scaffolder is now tested against a real `git`, not a stub that would accept any export.
  - **`@stone-js/aws-lambda-http-adapter`, `gcp-cloud-functions-http-adapter`, `node-http-adapter`,
    `tencent-scf-http-adapter`**: `proxy-addr` to 2.0.8 (critical: an IPv4-mapped IPv6 address let a
    client spoof the address the application trusts).
  - **`@stone-js/use-react`**: `vite` 6.4.6, `browserslist` 4.28.7 and `glob` 15.
  - **`@stone-js/i18n`**: `i18next` 25 to 26.3.4 (prototype corruption in `deepExtend`) and `glob` 15.
    i18next 26 removed `initImmediate` and `showSupportNotice`; the manager asks for `initAsync: false`
    and no longer needs the notice option. The instance is still ready and silent when `create()`
    returns.
  - **`@stone-js/notifications`**: the development dependency moves to `nodemailer` 10.1.4. The peer
    range accepts `^9.1.1 || ^10.1.4`: nodemailer 10 needs Node 20, and the package still supports
    Node 18. The nodemailer 9 line has no fix for several advisories, so an application that can run
    Node 20 should use 10. The tests now talk to the real library over a socket.
  - **`@stone-js/mcp-dev`**: `@modelcontextprotocol/sdk` 1.32 (six advisories: tasks not tied to their
    session, an unbounded request, bearer tokens accepted from another issuer, credentials sent to an
    unverified server) and `zod` 4. A tool's `inputSchema` is typed `ZodRawShapeCompat`, so a shape
    written with Zod 3 or Zod 4 is accepted.
  - **`@stone-js/filesystem`**, **`@stone-js/create`**, **`@stone-js/use-react-native`**: `glob` 15 and
    `cross-spawn` 7.1.1.

  The test toolchain moves to Vitest 4, whose `tinypool` replaces a version with a critical
  prototype-pollution flaw. Transitive packages without a patched release in their own major are raised
  through `pnpm.overrides`.

  TypeDoc accepts TypeScript up to 6.0. The website and the scaffolder declared none, so pnpm installed
  the latest one for their peers, 7.0.2, and the website build failed on `ts.SyntaxKind`. Both now
  declare `^5.9.3`.

- 51fa353: fix(use-react): the generated entry takes modules, not everything under `app/`

  The client, server and dev entries globbed `app/**/*.**` and eagerly imported the result. That takes images, stylesheets and JSON, and **i18n catalogues above all**: they live at the conventional `app/i18n`, they are meant to load one locale at a time, and a static import always wins over a dynamic one. So an application with lazy i18n shipped every catalogue of every locale in its entry chunk, and the only sign was a wall of Rollup warnings inside a build log.

  Reported by a pilot with 68 catalogues in two languages, whose entry chunk carried 860 KB of translations a given reader would never read.

  **Reproduced without any i18n at all**, which is what says where the defect is: two JSON files under `app/i18n` in the published React starter, and both strings land in the entry chunk. Nothing imported them.

  The entries now glob modules: `app/**/*.{ts,tsx,js,jsx,mjs}` when pages are bundled with everything else, `app/**/*.{ts,js,mjs}` when they come through their own module. Written once, used at the five places that generate an entry, so they cannot drift apart again. An entry spreads each module's exports into `stoneApp({ modules })`, so a data file swept in was not only weight in the chunk, it was junk in the module list.

  `stone.builder.input.all` and `stone.builder.input.app` still override, as before. One correction to the report: **they are read.** Measured on the starter, setting `input.all` does move the catalogues out of the entry. An application seeing no effect from it is almost certainly carrying its own exported `client.ts` whose glob is written out literally instead of `%pattern%`: the generator replaces the placeholder, and a file without one keeps whatever it was exported with, forever.

- 00f45f8: fix(use-react-native): the root component works, and the published subpaths carry their types

  Two defects in the renderer's public surface, both found by a pilot running the framework on a
  device, and both invisible from inside this repository.

  **`StoneNativeApp` could not be mounted where the documentation says to mount it.** It reads the
  screen stack through the service container, and the container is scoped to an event.
  `registerRootComponent` mounts the root before any event exists and outside every one that follows,
  so there is no container there: the first render threw `useStone(): no Stone context found` and the
  application red-screened at boot. Every starter mounts it exactly that way.

  Nothing caught it because every test in this package supplied a context, and `expo export` proves a
  bundle, never a boot. A component that cannot work without a context passed its suite by always
  being given one.

  The stack is now published where the build phase decides it, so a component outside every event can
  reach the same object. This is not a second source of truth: a navigation stack spans events by
  nature and was already a singleton on the blueprint. Inside a screen the container still wins,
  because inside an event it is authoritative. The new tests mount the root with no context above it,
  which is the case that ships.

  **Four published subpaths declared a `types` file that does not exist**: `@stone-js/use-react/cli`,
  and `use-react-native`'s `cli`, `metro` and `navigation`. A single-entry build whose source sits in
  a folder emits a folder, so `src/navigation/index.ts` becomes `dist/navigation/index.d.ts` and never
  `dist/navigation.d.ts`. The code resolved, so nothing failed; only the types were missing, and
  `StoneNativeStack`, the navigator the documentation recommends, imported as `any` with untyped
  options.

  A new `check:exports` runs in CI and fails when an `exports` target points at a file that is not
  there. It was verified by putting the broken path back and watching it refuse.

- 4b115a9: fix(use-react): `stone dev` starts again for a React application

  The generated dev-server entry imported `runDevServer` from `@stone-js/cli`. Both runners moved into this package when it took over the React build, and the template kept naming the package it had left, so every `stone dev` of a React application died before a single line of the application ran:

  ```
  import { runDevServer } from '@stone-js/cli'
  SyntaxError: The requested module '@stone-js/cli' does not provide an export named 'runDevServer'
  ```

  Reproduced on the published starter, and it has been broken since the build moved, not since the last release. Nothing caught it because no test starts a dev server, and the generated file is only ever executed by one. The two tests that covered this template asserted the import **as a string**, which is why they stayed green through the move; they now check the specifier and the name against the module itself, so renaming or moving a runner fails in the suite instead of at the first `stone dev` somebody runs.

- 4b115a9: chore(security): eight advisories published since the last release

  The lockfile audit refused, on both lockfiles, without a single dependency having changed here: the advisories are new, which is the whole reason that gate follows the lockfiles rather than a list somebody maintains.

  `browserslist` is the one that mattered, because it is a **direct** dependency of `@stone-js/use-react` and its two advisories are rated high (unbounded memory growth, and a crash through a prototype write). The declared range already allowed the patch, so refreshing was enough.

  The rest are transitive and pinned through `pnpm.overrides`, each in the lockfile that owns it, since a nested lockfile does not inherit the root's: `fast-uri` moved from `>=4.1.2` to `>=4.1.3` (three high advisories), `qs` to `>=6.16.0`, and `@xmldom/xmldom` to `>=0.8.15` and `>=0.9.12` in the monorepo starter, where two branches of it coexist under Expo and each needed its own pin.

  Nothing in the framework's own code changes.

- c142c6e: fix(use-react): a server-rendered page carries the public environment script

  An SSR document served `<!--env-js-->` verbatim to every visitor, while the built `index.html` sitting next to it carried `<script src="/env/environments.js">`. So `window.process.env` was empty on a page rendered by the server and populated on the same page rendered by the client, and nothing said so.

  Reported by a pilot as reproducible. It is, and the build pipeline says why without needing a build:

  ```
  6  GenerateReactServerFileMiddleware   reads dist/.stone/tmp/index.html and freezes it into the server bundle
  7  BuildReactServerAppMiddleware       bundles the server, marker and all
  8  BuildReactCleaningMiddleware        moves that same file to dist/index.html
  9  GeneratePublicEnvFileMiddleware     replaces the marker in dist/index.html
  ```

  The template is captured at step 6 and the marker is replaced at step 9, on a file the server never reads again. The client got the script; the server kept the comment, for the life of the build.

  The injection now happens where the template is captured, before it is frozen into the bundle. And it is one function used by the three places that do it, because three hand-written copies of one replacement is how one of them stayed wrong through a release.

  The end-to-end run on a real SSR application with a `.env.public` is the one check I could not perform here; the pipeline order and a unit test are what this rests on.

- 4b115a9: feat(use-react): a link addressed by route name, and the hook behind it

  ```tsx
  <StoneLink name='notes.show' params={{ id: note.id }}>Read it</StoneLink>
  <StoneLink name='notes.index' query={{ page: 2 }} hash='top'>Page 2</StoneLink>
  ```

  `StoneLink` took a path, as `href` or `to`. Writing a path in a component makes the component own something the router owns: the day the path changes, every link that spelled it out is wrong, and nothing says so. A link that names a route cannot go stale, and a name nobody declared says so in the console instead of rendering a broken address that looks fine.

  Everything `router.generate()` accepts is a prop: `params`, `query`, `hash`, `protocol` and `withDomain`. The generation is the router's own, so a link and a redirect built from the same name cannot disagree.

  **The resolution lives in `@stone-js/use-react-core`, as `useLink`.** An anchor is a browser element and a route name is not: a React Native application has no `<a>` and needs exactly what the hook returns, so only the rendering belongs to this package.

  ```ts
  const { href, isCurrent, navigate } = useLink({
    name: "notes.show",
    params: { id },
  });
  ```

  **A parameterised link is highlighted correctly for the first time.** The selected class compared the generated `/notes/42` against the current route's pattern `/notes/:id`, which are never equal, so a link to any route with a parameter was never marked current. A named link is compared by name and by the parameters it named; one that names no parameter is current for every value of them, which is what a navigation highlight wants. A raw address is still compared against the current path.

  `href` and `to` keep working, with `to` still accepting either a path or `NavigateOptions`: nothing to change in an existing application. `name` is the one to write now, and the props are a union, so the compiler asks for one of the three instead of letting a link render with nothing to point at.

  One more thing the tests caught: the failure path resolves the bound logger, or falls back to `console`, and never the static `Logger`, which throws when it has not been initialised. Warning about a broken link must not break the page.

- Updated dependencies [998a38c]
- Updated dependencies [e3eaa2d]
- Updated dependencies [4b115a9]
  - @stone-js/cli@0.8.20
  - @stone-js/filesystem@0.8.20
  - @stone-js/use-react-core@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/pipeline@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/browser-core@0.8.20
  - @stone-js/browser-adapter@0.8.20
  - @stone-js/node-cli-adapter@0.8.20
  - @stone-js/use-view@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
- Updated dependencies [859d6ed]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/pipeline@0.8.19
  - @stone-js/cli@0.8.19
  - @stone-js/browser-adapter@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/node-cli-adapter@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/use-react-core@0.8.19
  - @stone-js/use-view@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/use-react-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/pipeline@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/filesystem@0.8.18
  - @stone-js/router@0.8.18
  - @stone-js/browser-core@0.8.18
  - @stone-js/browser-adapter@0.8.18
  - @stone-js/node-cli-adapter@0.8.18
  - @stone-js/use-view@0.8.18
  - @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-adapter@0.8.17
  - @stone-js/browser-core@0.8.17
  - @stone-js/cli@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/node-cli-adapter@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/use-react-core@0.8.17
  - @stone-js/use-view@0.8.17
  - @stone-js/pipeline@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [2c11b54]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/http-core@0.8.16
  - @stone-js/cli@0.8.16
  - @stone-js/use-react-core@0.8.16
  - @stone-js/use-view@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/pipeline@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/filesystem@0.8.16
  - @stone-js/browser-core@0.8.16
  - @stone-js/browser-adapter@0.8.16
  - @stone-js/node-cli-adapter@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/pipeline@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/http-core@0.8.15
- @stone-js/router@0.8.15
- @stone-js/browser-core@0.8.15
- @stone-js/browser-adapter@0.8.15
- @stone-js/node-cli-adapter@0.8.15
- @stone-js/use-view@0.8.15
- @stone-js/use-react-core@0.8.15
- @stone-js/cli@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [13915d4]
- Updated dependencies [311d395]
  - @stone-js/router@0.8.14
  - @stone-js/node-cli-adapter@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/use-react-core@0.8.14
  - @stone-js/cli@0.8.14
  - @stone-js/use-view@0.8.14
  - @stone-js/browser-adapter@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/pipeline@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/use-react-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/pipeline@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/filesystem@0.8.13
  - @stone-js/router@0.8.13
  - @stone-js/browser-core@0.8.13
  - @stone-js/browser-adapter@0.8.13
  - @stone-js/node-cli-adapter@0.8.13
  - @stone-js/use-view@0.8.13
  - @stone-js/cli@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [03bf130]
- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
- Updated dependencies [c971168]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12
  - @stone-js/http-core@0.8.12
  - @stone-js/use-react-core@0.8.12
  - @stone-js/use-view@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/browser-adapter@0.8.12
  - @stone-js/browser-core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/node-cli-adapter@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/pipeline@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- b568e53: refactor(use-react): the React renderer now carries its own build

  The CLI knew how to build a React application. It shipped Vite, `@vitejs/plugin-react`,
  `vite-plugin-babel` and `browserslist` to prove it, and a project that renders nothing on a screen
  installed all four. That was backwards: the tool that runs commands does not get to know what a
  view is, and the one qualified to answer how React views become an application is the React
  renderer.

  So the answer moved to where it belongs. `@stone-js/use-react` now owns the React build end to end
  (CSR, SSR, SSG, the dev server, the preview server, the console build and the SSG prerender) and
  declares it as a CLI plugin, auto-discovered from `stone.cliPlugin`. Installing the renderer is
  still all a React project does; the CLI simply no longer pretends to know why.

  **The CLI keeps one target, `server`, and its dependency on the renderer is gone.** It was a real
  dependency, in a package a backend-only project installs, and removing it also removed the last
  cycle in the workspace: `@stone-js/cli` and `@stone-js/use-react` used to depend on each other, so
  the order they built in was whatever pnpm decided that day. The renderer builds after the CLI now,
  which is the only order that ever made sense.

  **Nothing changes for an application.** `stone dev`, `stone build`, `stone preview`, `stone serve`
  and `stone build react` behave as before, because the target is registered the same way the native
  one is: a config-phase middleware, additive, so a project that declared its own targets keeps them.
  This was verified rather than assumed. The three rendering modes were built from the same sources
  before and after the move, in both the declarative and the imperative style, and produced the same
  set of output files, with the SSG prerender still carrying its rendered markup. The one difference
  in the bundles is that a blueprint an application does not reach is now tree-shaken out of it.

  **Only a project importing the CLI's React internals has anything to do**, and only if it reached
  past the public commands: `ReactBuilder`, the build middleware, `viteConfig`, the entry-point
  templates and the SSG helpers are now imported from `@stone-js/use-react/cli` instead of
  `@stone-js/cli`. The CLI's own helpers they build on (`isCSR`, `isSSR`, `isSSG`, `isTypescriptApp`,
  `generatePublicEnvironmentsFile`, `getStoneBuilderConfig` and the rest) stay where they are.

  **One behaviour did change, and for the better: the SSG prerender now runs its SSR server on the
  Node that is building.** It spawned `node`, a bare command name resolved through `PATH`, which
  decides neither that the interpreter is the one that just produced the bundle nor that the directory
  it came from is trustworthy. `process.execPath` answers both. The two SSG lab applications still
  pre-render their routes with their markup intact, which is how a wrong interpreter would have shown
  itself.

  This is the same move the native target already made, applied to the platform that came first. A
  module owns its build, the CLI owns none of them, and adding a renderer to the ecosystem no longer
  means editing the CLI.

- Updated dependencies [b2ff332]
- Updated dependencies [13cebd1]
- Updated dependencies [b568e53]
  - @stone-js/cli@0.8.11
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/use-react-core@0.8.11
  - @stone-js/browser-adapter@0.8.11
  - @stone-js/browser-core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/node-cli-adapter@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/use-view@0.8.11
  - @stone-js/pipeline@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- 18644c8: feat(router): navigation becomes an effect the platform provides, not an assumption

  `Router.navigate()` was the one place the universal router stopped being universal: it reached
  straight for `window.history` and `window.dispatchEvent`, and threw outside a browser. Everything
  around it, matching and generating a path from a route name, is platform-independent already.

  Only that last step is now delegated, to a `RouterNavigator` under `stone.router.navigator`:

  ```ts
  export type RouterNavigator = (context: NavigationContext) => void;
  // NavigationContext: { path, replace, options }
  ```

  The router still does the platform-independent work before calling it, so a navigator receives a
  resolved path and performs one effect. `browserNavigator` is the fallback when none is configured,
  and it is the exact behaviour that was inlined before (push or replace a History entry, then
  announce it so the adapter re-enters the kernel), which means **nothing changes for a web
  application**: a `navigate()` outside a browser still throws the same `RouterError`.

  The fallback lives in `Router.navigate()` and deliberately **not** in the router's blueprint. Pinning
  it there would make "not configured" indistinguishable from "configured to be the browser", and an
  adapter for another platform could never tell whether it was free to install its own: it could not,
  and `navigate()` on a phone threw "browser environment" instead of navigating.

  One ordering nuance for the curious: with a route name and no browser, the missing-route error now
  surfaces before the missing-browser one, because resolving the path no longer waits behind a
  platform check.

  **`ViewEngine` no longer requires a DOM element to mount into.** `mount` and `hydrate` were typed
  `(node, container: Element)`, a DOM type in the middle of the engine-agnostic contract. The host is
  now a third type parameter defaulting to `Element`, so every existing engine and call site is
  unchanged, and an engine on a platform with no element tree (React Native registers a root
  component) can name its own host.

  **`ReactViewEngine` no longer instantiates a `TextEncoder` at import time.** It moved inside the
  streaming helper that uses it. Importing a module should not require a global that only server
  streaming needs, and some client engines do not have it.

  Together these are what a platform outside the browser needs from the shared layers, and they are
  the reason the React Native work needs no fork of the router or of the view contract.

- 318cbf5: refactor(use-react): the platform-independent half becomes `@stone-js/use-react-core`

  Both React renderers, the web one and the native one, do the same work before they differ.
  Resolving which component answers a route, loading a lazy page, running its loader, wrapping
  it in its layout, merging the head, running the view hooks: none of that is web or native.
  It now lives in `@stone-js/use-react-core`, and `@stone-js/use-react` depends on it and
  re-exports it.

  **Nothing changes for you.** Every symbol you imported from `@stone-js/use-react` still
  comes from `@stone-js/use-react`: its public surface was measured before and after the split
  and is identical, 176 exports either way. No import in an application, a starter or the CLI
  moves.

  **Why a package and not a folder.** A React Native bundler resolves every import it sees,
  including dynamic ones, so a module that reaches for `react-dom` cannot be loaded on a phone
  at all, whatever its code paths do at runtime. `@stone-js/use-react`'s published entry also
  pulls the SSR bundle, and with it `node:http`. The split is what makes one domain reachable
  from both platforms; the emitted `dist/index.js` of the new package is checked to import
  nothing but `@stone-js/core`, `@stone-js/router`, `@stone-js/use-view` and `react`.

  What stayed in `@stone-js/use-react`: mounting a root and hydrating server markup, the HTML
  shell, the snapshot script tag, the `ReactViewEngine`, `StoneLink`, `StoneOutlet`,
  `StoneError`, the DOM helpers, the server and browser sub-trees, and the two hooks that need
  the web runtime (`useRuntime`, `useHead`). What moved: the page, layout and error-page
  contracts and their decorators, the React context, the eleven platform-independent hooks,
  view providers, the blueprint middleware that reads decorator metadata, and the render
  orchestration.

  One behaviour change, and it is the seam that made the split possible:
  `buildAdapterErrorComponent` no longer imports the `StoneError` component. It takes an
  optional `fallback` component instead, and `@stone-js/use-react` passes `StoneError` as it
  always did. Called without a fallback it now returns `undefined` rather than rendering an
  `<h1>`, because a package that may be rendering native views cannot reach for HTML.

  `ReactViewEngine` gained the tests it was missing (mount update, hydration, stream
  cancellation, a failing shell), which took `@stone-js/use-react` from 96.55% to 100% function
  coverage on the way through.

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
- Updated dependencies [318cbf5]
  - @stone-js/router@0.8.10
  - @stone-js/use-view@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/use-react-core@0.8.10
  - @stone-js/browser-adapter@0.8.10
  - @stone-js/browser-core@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- 2ed390b: A test keeps the application's platform, so every context is testable in memory.

  The harness introduced a `test` platform of its own, and that quietly broke fidelity: adapters
  contribute much of what an application is through **platform-conditional** blueprint middleware
  (`if (blueprint.get('stone.adapter.platform') === NODE_HTTP_PLATFORM) …` sets the HTTP response
  type). Under a platform nobody declared, every one of those conditions was false and the kernel built
  a bare `OutgoingResponse`. A JSON API survived, because passing content through is all it needs; a
  rendered page did not, because the view layer calls `response.isError()`.

  A test is now the same context minus the network: the platform, the response type and the error
  handlers are the application's own, and only the integration is replaced. Adapter middleware is
  dropped, since it exists to normalise a raw platform event and a test supplies a ready
  `IncomingEvent`.

  `createTestApp({ platform })` names the context when an application stacks several — the HTTP context
  of an app that is also a CLI, or the browser context of a pure SPA, where neither adapter claims the
  default and nothing was selected at all. It uses the core's own selection rule rather than a
  mechanism of its own.

  `@stone-js/use-react` renders into a minimal HTML shell when no template is configured, warning once,
  instead of refusing to render. A build always generates one; reaching the fallback means either a test
  (where it is the point) or a build that did not run, and an unstyled page with a warning beats a page
  that cannot render. The shell carries what the renderer splices into, `<title>` included, because a
  page's title is replaced in place rather than inserted.

  Verified through `stone test` on four real applications: a REST API, SSR, SSG and a SPA.

- Updated dependencies [97a6730]
- Updated dependencies [0629318]
- Updated dependencies [5e01789]
- Updated dependencies [be13033]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [b3efe5f]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/browser-adapter@0.8.9
  - @stone-js/browser-core@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/router@0.8.9
  - @stone-js/use-view@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/http-core@0.8.8
- @stone-js/router@0.8.8
- @stone-js/browser-core@0.8.8
- @stone-js/browser-adapter@0.8.8
- @stone-js/use-view@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/http-core@0.8.7
- @stone-js/router@0.8.7
- @stone-js/browser-core@0.8.7
- @stone-js/browser-adapter@0.8.7
- @stone-js/use-view@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/http-core@0.8.6
- @stone-js/router@0.8.6
- @stone-js/browser-core@0.8.6
- @stone-js/browser-adapter@0.8.6
- @stone-js/use-view@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/http-core@0.8.5
- @stone-js/router@0.8.5
- @stone-js/browser-core@0.8.5
- @stone-js/browser-adapter@0.8.5
- @stone-js/use-view@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/http-core@0.8.4
- @stone-js/router@0.8.4
- @stone-js/browser-core@0.8.4
- @stone-js/browser-adapter@0.8.4
- @stone-js/use-view@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/http-core@0.8.3
- @stone-js/router@0.8.3
- @stone-js/browser-core@0.8.3
- @stone-js/browser-adapter@0.8.3
- @stone-js/use-view@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/browser-adapter@0.8.2
  - @stone-js/browser-core@0.8.2
  - @stone-js/http-core@0.8.2
  - @stone-js/router@0.8.2
  - @stone-js/use-view@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/browser-adapter@0.8.1
  - @stone-js/browser-core@0.8.1
  - @stone-js/http-core@0.8.1
  - @stone-js/router@0.8.1
  - @stone-js/use-view@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Use React" extension will be documented in this file.

## Unreleased

## [0.3.1](https://github.com/stone-foundation/stone-js-use-react/compare/v0.3.0...v0.3.1) (2026-06-13)

### Miscellaneous Chores

- update Stone core dep ([#20](https://github.com/stone-foundation/stone-js-use-react/issues/20)) ([3191345](https://github.com/stone-foundation/stone-js-use-react/commit/319134518a471690f95933069a79f8952618b6e3))

## [0.3.0](https://github.com/stone-foundation/stone-js-use-react/compare/v0.2.0...v0.3.0) (2026-03-29)

### Features

- improve StoneLink, StoneOutlet and Page ([#17](https://github.com/stone-foundation/stone-js-use-react/issues/17)) ([738ee77](https://github.com/stone-foundation/stone-js-use-react/commit/738ee7736347a79ab88cc9161d7660849d659203))

## [0.2.0](https://github.com/stone-foundation/stone-js-use-react/compare/v0.1.0...v0.2.0) (2025-06-16)

### Features

- split backend and frontend modules for frontend compatibility ([#6](https://github.com/stone-foundation/stone-js-use-react/issues/6)) ([cea717d](https://github.com/stone-foundation/stone-js-use-react/commit/cea717df59d931171c9b983d21c54ed07570bf46))

## 0.1.0 (2025-06-13)

### Features

- initial release with full SSR/SPA React integration ([#1](https://github.com/stone-foundation/stone-js-use-react/issues/1)) ([24ac478](https://github.com/stone-foundation/stone-js-use-react/commit/24ac47827834abe5b56b9c1fd2db34239644d86b))

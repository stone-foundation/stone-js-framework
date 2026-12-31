# @stone-js/use-react-core

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 5e2fa3a: fix(use-react-core): a link follows each navigation, also from a layout that stays mounted

  0.8.20 moved the "is this link the current one" calculation into `useLink`. For a raw address (`href` or `to` as a string) it compared the link with `useEvent().pathname`. That event is the one the page was first rendered for, and a layout is mounted once, with the first event: when the application then navigates, Stone renders the new page into the layout's outlet and leaves the layout and its context as they were. The link of the first page stayed marked current, in the layout and in the pages, for the whole session. 0.8.19 followed the route live, with a subscription to the router's `ROUTED` event. A named link had the matching problem: its parameters were read from the route, which the router announces before it binds them, so they were the previous navigation's, or absent on the first one.

  **Reproduced against the real router**, which announces a navigation with the event it carries and the route, before binding the route's parameters, and keeps one route object for every navigation that lands on it: a first announcement finds the parameters unbound ("Event is not bound"), the next one finds the previous navigation's (`{ id: '1' }` while navigating to `/notes/2`). A navigation from `/notes/1` to `/notes/2` is also one route, so the previous `useRoute()` found no state to update.

  **Fix.** One subscription, `useLocation()`, now serves `useRoute()`, the new `usePathname()` and `useLink()`. It reads what the announcement carries, the route and the path of the event, which belong to that navigation, and it updates when either changes. A raw address is compared with the live path. A named link is compared by name, and a named link that names parameters by the path it points at (so `/notes/2` is not `/notes/1`, and a query or a fragment on the link changes nothing). The comparison is by path and not by the route's parameters, for the reason above. `useRoute()` now also updates on a navigation to the same route with other parameters, which its documentation already said.

  **New exports.** `usePathname()`, the path the application is on, kept up to date (unlike `useEvent().pathname` inside a layout), and `useLocation()` with its `CurrentLocation` type, for a component that wants the route and the path together. A component that read the live path through its own subscription can use `usePathname()` instead.

  **Why no test saw it.** The suites gave the link a router whose `on` is a function that never emits, so what a link says after a navigation was never exercised. The new suite drives the navigation in the router's order (announce, then bind, one route object) through a layout that stays mounted, and fails on the previous code: the first page's link stays marked, and the link to the first note stays marked after the second one is opened.

- c4a56a8: fix(cli): the scaffolder, the typings check, the Vite export, the browser bundle and the page contract do what they say

  Ten defects found by running the tools on real projects, each now covered by a test that runs the real thing.

  `pnpm dlx @stone-js/create` failed with `spawn stone ENOENT`: it started a `stone` binary looked up on the PATH, and a project that has not been installed has none. It now starts the CLI it depends on. `stone init` also writes the project name in `package.json` (a scoped name as typed, any other as the directory name made valid for npm) instead of leaving the id of the starter.

  `stone typings` failed under pnpm, which writes `.bin/tsc` as a shell script that Node cannot run. The compiler is now found as `typescript/bin/tsc`, in the project and else in the CLI, and a missing one says how to install it. `stone export vite` failed with ENOENT because the file it copies was never built; it is now shipped as `vite.config.js` in the package.

  `StoneClient`, `StonePage` and `StoneServer` were `undefined` at runtime in the built `@stone-js/use-react-core`, because its build skipped `.tsx` files. `react-dom/server` was loaded by every browser page: it is now imported where the server renders, and the default Vite config keeps it out of the `vendor` chunk. On the SPA lab app the code loaded at start drops from 566,711 to 360,711 bytes (172,391 to 109,277 gzipped). `getServerContent` is now asynchronous, which only matters to code that calls it directly.

  `stone build -r ssg` found the routes of the pages only when the views were lazy; it now reads them in both modes. `@Page('/path', { headers })` had no effect and is now applied to the response, before the handler runs, so a header the handler returns still wins. A handler that returns `{ data, total }` hands the page only `data`, which is the documented contract for `@PageStatus`, but nothing said so: in development a warning now names the keys that are left out. A function used as a head value was written with its source code: it is now left out, with a warning in development. The comment of `runServerLoader` said it never throws; on the client it does, and the comment now says so.

  `stone deploy --help` printed the help of the CLI, because yargs answered it before the command reached the application's own console: a task the program does not know is now handed to its wildcard command with its flags. A command declared without an alias answered any event that carried no task, ahead of the wildcard command, because `undefined === undefined`; an event with no task now matches nothing.

- Updated dependencies [a522a97]
- Updated dependencies [9f8ed31]
- Updated dependencies [e57d8bb]
- Updated dependencies [c4a56a8]
- Updated dependencies [b11fac0]
- Updated dependencies [b11fac0]
  - @stone-js/use-view@0.8.21

## 0.8.20

### Patch Changes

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

  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/browser-core@0.8.20
  - @stone-js/use-view@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/use-view@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/router@0.8.18
  - @stone-js/browser-core@0.8.18
  - @stone-js/use-view@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-core@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/use-view@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [2c11b54]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/http-core@0.8.16
  - @stone-js/use-view@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/browser-core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/http-core@0.8.15
- @stone-js/router@0.8.15
- @stone-js/browser-core@0.8.15
- @stone-js/use-view@0.8.15

## 0.8.14

### Patch Changes

- 13915d4: fix(use-react-core): a failing page says so, instead of failing quietly

  When a page threw, the framework rendered its error page and told nobody. The response looked
  successful: a status the handler chose, well-formed HTML, an application still serving. The only
  trace left anywhere was `{"name":"TypeError"}` in the hydration snapshot, and a message-less
  `TypeError` on a path that never mentions the thing that threw is close to undiagnosable.

  That is not hypothetical. It is exactly how the compression bug in `@stone-js/http-core` hid: hours
  of bisecting a page element by element, and the answer only appeared after temporarily patching a
  built package to print what it was discarding.

  **The error is now logged where it is swallowed**, with its stack, which reads as name, message and
  frames. Logged rather than rethrown, because the response is legitimate: the point is to be told, not
  to turn a handled error into an unhandled one. A container that cannot resolve a logger does not fail
  the response either.

  **The snapshot carries the message only when the application asked to be debugged.** It is serialized
  into the page and sent to the browser, and a message can name a file, a query or a column, none of
  which is a client's business. With `debug: true` the message is there, which is what a developer
  opening devtools wants; without it, a name, as before.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/router@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/use-view@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/router@0.8.13
  - @stone-js/browser-core@0.8.13
  - @stone-js/use-view@0.8.13

## 0.8.12

### Patch Changes

- c971168: docs: the framework's examples stop citing a private package

  The view provider documentation taught its two registration paths with `@noowow/design-system`,
  a package nobody reading the docs can install, listed among MUI and Chakra as though it were one of
  them. It shipped in the published declarations and in TypeDoc. The examples now use MUI's real
  `createTheme` / `ThemeProvider`, which is the archetypal case the mechanism exists for, and which
  a reader can actually run.

  It also fixes the examples: both snippets passed a `theme` that was never defined in them.

  **And the full React starters stop scaffolding someone else's copyright.** Their footers read
  `2025 Stone.js © Noowow Labs` and `Stone.js © 2025 Stone Foundation`, so an application generated
  from a starter shipped a client's or the framework's name in its own footer, with a year that was
  already stale. They now read `© <current year> Your Company · Built with Stone.js`: a placeholder
  that says what to replace.

- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
- Updated dependencies [c971168]
  - @stone-js/http-core@0.8.12
  - @stone-js/use-view@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/browser-core@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/browser-core@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/use-view@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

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
  - @stone-js/router@0.8.10
  - @stone-js/use-view@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/browser-core@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10

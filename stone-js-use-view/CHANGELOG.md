# @stone-js/use-view

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 9f8ed31: refactor(use-view): the head names the primitives it writes, so an object is never written by default

  A head value that is an object with no string form was already left out, but the guard was written so that a static analyzer could not see it. The guards now list the primitives that have a string and hand an object that has a string form to a function that says so in its type. The same values give the same text. The platform name of the `stone check` finding about a missing adapter is guarded the same way.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- c4a56a8: fix(cli): the scaffolder, the typings check, the Vite export, the browser bundle and the page contract do what they say

  Ten defects found by running the tools on real projects, each now covered by a test that runs the real thing.

  `pnpm dlx @stone-js/create` failed with `spawn stone ENOENT`: it started a `stone` binary looked up on the PATH, and a project that has not been installed has none. It now starts the CLI it depends on. `stone init` also writes the project name in `package.json` (a scoped name as typed, any other as the directory name made valid for npm) instead of leaving the id of the starter.

  `stone typings` failed under pnpm, which writes `.bin/tsc` as a shell script that Node cannot run. The compiler is now found as `typescript/bin/tsc`, in the project and else in the CLI, and a missing one says how to install it. `stone export vite` failed with ENOENT because the file it copies was never built; it is now shipped as `vite.config.js` in the package.

  `StoneClient`, `StonePage` and `StoneServer` were `undefined` at runtime in the built `@stone-js/use-react-core`, because its build skipped `.tsx` files. `react-dom/server` was loaded by every browser page: it is now imported where the server renders, and the default Vite config keeps it out of the `vendor` chunk. On the SPA lab app the code loaded at start drops from 566,711 to 360,711 bytes (172,391 to 109,277 gzipped). `getServerContent` is now asynchronous, which only matters to code that calls it directly.

  `stone build -r ssg` found the routes of the pages only when the views were lazy; it now reads them in both modes. `@Page('/path', { headers })` had no effect and is now applied to the response, before the handler runs, so a header the handler returns still wins. A handler that returns `{ data, total }` hands the page only `data`, which is the documented contract for `@PageStatus`, but nothing said so: in development a warning now names the keys that are left out. A function used as a head value was written with its source code: it is now left out, with a warning in development. The comment of `runServerLoader` said it never throws; on the client it does, and the comment now says so.

  `stone deploy --help` printed the help of the CLI, because yargs answered it before the command reached the application's own console: a task the program does not know is now handed to its wildcard command with its flags. A command declared without an alias answered any event that carried no task, ahead of the wildcard command, because `undefined === undefined`; an event with no task now matches nothing.

- b11fac0: fix(use-view): head attributes without a value are left out, and `class` accumulates the same way on the client as on the server

  Two follow-ups to the `<html>` / `<body>` attribute merge.

  **An attribute whose value is `undefined` or `null` is omitted.** `htmlAttributes({ lang: undefined })` rendered `lang="undefined"` (and `null` rendered `lang="null"`), which also replaced the template's own `lang="en"` with the word `undefined`. The shared `serializeAttributes` wrote every value through `String()`, and the client side did the same for `<meta>`, `<link>` and `<script>`. Now such an attribute is not written, so the template's value stays and `{ lang: locale }` is safe when `locale` may be unknown. The declared type allows it (`Record<string, string | null | undefined>`). Strings, numbers and the empty string are written exactly as before, and the values of `<html>` / `<body>` attributes stay strings (a boolean is still written as `"true"` / `"false"`, which `aria-*` and `data-*` attributes need).

  The server already skipped missing values and `false`, and wrote `true` as a bare attribute, on `<meta>`, `<link>` and `<script>`. The browser did not: for a `<link>` it wrote `"undefined"` for a missing value and `"false"` for `false` (an attribute that is present, so it meant the opposite) and `"true"` for `true`; for a `<script>` and a `<meta>` it wrote `"undefined"` for a missing value (booleans on a script were already right). It now follows the server: missing and `false` mean no attribute (and remove one a previous head set), `true` is a present, empty attribute. A link or script that is applied again unchanged is left untouched, booleans included.

  **`class` merges across nested heads and on the live element.** `HeadManager` merged nested heads with an object spread, so a page's `class` replaced the layout's, and `applyHeadToDocument` called `setAttribute('class', ...)`, which replaced the whole attribute, template classes included: the server merged and the browser overwrote. Now:

  - `HeadManager.merge()` and the `htmlAttributes()` / `bodyAttributes()` setters combine `class` tokens, outer head first, each token once. Every other attribute is won by the inner head, by name and case-insensitively, keeping its place. An inner attribute without a value does not wipe the outer one.
  - `applyElementAttributes` / `applyHeadToDocument` add the head's tokens to the element's `class` instead of replacing it. A later call that names `class` takes back the tokens Stone.js added earlier (so a navigation does not pile classes up) and never removes a token the element already had. Nothing is written when nothing changes.

  Behaviour to know: calling `bodyAttributes({ class: 'a' })` then `bodyAttributes({ class: 'b' })` on one head now gives `a b`, where the second call used to replace the first. A call to `applyElementAttributes` / `applyHeadToDocument` that does not name `class` leaves `class` alone, as before.

  **The browser writes the same `<meta>` and `<script>` elements the server does.**

  - `applyScript` put the `content` of an inline script in a `content` attribute, so the code never ran and the text stayed empty, while the server writes it as the script's text. It now sets the text with `textContent` (never `innerHTML`), before the element is inserted. A script with no `type`, or a JavaScript one, runs when inserted, exactly as on the server; `application/ld+json` and other data types stay inert. An inline script is identified by its attributes, so a changed `content` updates the same element and the same descriptor applied again changes nothing (it used to be added again on every apply). Scripts with a `src` are identified by their `src` as before.
  - `applyMeta` only knew `name`, `property` and `content`: `charset`, `http-equiv`, `itemprop` and every other attribute were dropped, and a meta with only one of those was ignored. It now writes every field the server serializes, identifies elements the way `HeadManager` dedupes them (`name`, else `property`, else `http-equiv`; `charset` once per document, an existing one, the template's included, is kept; a lone `itemprop` by its whole shape), and a later head replaces the element it names, attributes it leaves out included. A meta no field identifies is still ignored. A `name` containing a quote no longer throws a selector error.
  - Attribute names on head elements are sanitized as on the server, instead of throwing on an invalid name.
  - A JSON-LD block is no longer added again on every apply: the same block applied twice is one element.
  - **A page rendered on the server was written a second time by the client.** The server's head elements carry no marker, so the first client apply found none of them and appended a twin of every meta, link, style, script and JSON-LD block. Now that inline scripts run, that would also have run an inline script twice. The client takes over an element that is exactly what the descriptor describes (same attributes, same text) instead, and leaves any other element of the template alone.

  **The other gaps between the browser's head and the server's.**

  - `applyStyle` wrote only `type` and `media`; it now writes every attribute of the descriptor (`nonce`, `id`, `data-*`, ...) with the server's name sanitizing and value rules, and a style Stone.js already made with the same content is updated in place, attributes the new descriptor leaves out removed.
  - `head.base` was ignored by the client. It is now written as the server writes it: one `<base>` per document, none without an `href`. A `<base>` of the template is left alone (as a `charset` is) unless it is exactly the head's, which Stone.js then takes over; the one Stone.js made is updated in place.
  - `MetaDescriptor.content` was typed as required, yet a `charset` or `itemprop` meta has none and an `http-equiv` one is often built without a cast. `content` is now optional, and `charset`, `http-equiv` and `itemprop` are typed fields, so `metas: [{ charset: 'utf-8' }]` compiles. A reader of `meta.content` now sees `string | undefined`.
  - `applyLink` built a CSS selector from `rel` and `href`, so a quote in either threw. It now walks the links, like `applyMeta` and `applyScript`.
  - On `link` and `script` updates, attributes a later descriptor leaves out are removed, as `applyMeta` now does. Only elements Stone.js owns (marked by it, or taken over from the server because they matched exactly) are ever updated: the template's own elements are never touched.

  Behaviour to know: two inline scripts of one shape (same attributes) that come from separate `applyHeadToDocument` calls, for instance two components each calling `useHead`, are one element, and the later content replaces the earlier text without running again. Give each an `id` to keep them apart. In one head, several scripts of one shape stay separate.

- b11fac0: fix(use-view): `<html>` and `<body>` attributes from the head are merged with the template's, not appended

  `applyHeadToHtml` wrote the head's `htmlAttributes` and `bodyAttributes` after whatever the template's opening tag already carried. The framework's own templates say `<html lang="en">`, so a page that set `lang: 'fr'` was served as `<html lang="en" lang="fr">`: a duplicate attribute (invalid HTML), and since a browser keeps the first one, the page's real language was the wrong one. The same happened to every other attribute both sides named, and a `class` on `<body>` was lost entirely.

  The attributes are now merged by name, case-insensitively. An attribute the head names replaces the template's value in place; `class` is the exception and combines, template tokens first then the head's, each token once; attributes only the template has are kept; attributes only the head has are added at the end of the tag, written by `serializeAttributes` as before (same name sanitizing, same escaping). The template's quoting (double, single or none) and spacing are left alone for everything the head does not touch, and a `>` inside a quoted value no longer ends the tag early.

  A template that has no attribute in common with the head produces exactly the output it did before. The default `lang="en"` in the React templates stays: it is the right default for a page whose head sets nothing, and it is now overridden cleanly by a head that does.

  Two related corrections in the same function: the attributes are merged before the head is injected, so text the head carries (an inline script that mentions `<body>`) can no longer be mistaken for the document's own tag, and `<html-x>` is no longer read as `<html>`. The scan of the opening tag is one left-to-right pass with no backtracking, covered by a test with a large hostile template.

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/router@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/router@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/router@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/router@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/router@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/router@0.8.14
  - @stone-js/core@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/router@0.8.13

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

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/router@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/router@0.8.11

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

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
  - @stone-js/router@0.8.10
  - @stone-js/core@0.8.10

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
  - @stone-js/core@0.8.9
  - @stone-js/router@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/router@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/router@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/router@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/router@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/router@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/router@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/router@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/router@0.8.1

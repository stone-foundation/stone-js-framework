# @stone-js/testing

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- b3675c0: fix(testing): decorated classes work under plain vitest and `stone test` on Vite 6, 7 and 8

  A test runner transpiles instead of building, so it has to be told to emit TC39 decorators (the form Stone.js reads through `Symbol.metadata`). Until now that was an `esbuild` option, which Vite 6 and 7 honour. Vite 8 replaced esbuild with Oxc, which ignores that option and cannot emit this form at all, so every decorated class failed with the "legacy decorator" error, under `stone test` and under plain `vitest` alike.

  - `@stone-js/testing/vitest` now exports `decoratorsPlugin()`, a Vite plugin that lowers the decorators of TypeScript files with esbuild before the bundler sees them. It is the same transformer and the same semantics Vite 6 and 7 used, so it works on every Vite version. `decoratorSemantics` stays for a project that is on Vite 6 or 7 and prefers the option. `@stone-js/testing` now depends on `esbuild`.
  - `stone test` uses the plugin when the project has a version of `@stone-js/testing` that publishes it, and falls back to the `esbuild` option otherwise.
  - The error a legacy-form decorator throws no longer tells you to run the suite with `stone test` (which is what had just failed). It names the cause and the two fixes: `decoratorsPlugin()` on any Vite, or the `esbuild` option on Vite 6 and 7. The class, method and field forms now share one message instead of two stale copies.

  A project on Vite 8 should upgrade `@stone-js/testing` and `@stone-js/cli`; with plain `vitest`, add `plugins: [decoratorsPlugin()]` to the config.

  The new tests transform a file that uses the framework's real `@Service` decorator, import the output and read its metadata, and load the generated `stone test` config in a real Node process.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a5c116e: fix(service-container): a binding written through an alias replaces what the alias names

  `createTestApp({ bindings })` could not replace a service registered with an alias. `@Service({ alias })` and `defineService(..., { alias })` register the service once and make the alias point at it, and the container resolves an alias before anything else. A test binding is written with `container.instance(name, value)`, which stored the value under the alias name itself: a second entry that nothing could ever read, because reading goes through the alias to the service. The real service answered, the fake was ignored, and the test passed or failed for the wrong reason.

  Reading and writing now agree. `instance()`, `singleton()` and `binding()` resolve an alias to the binding it names before they write, so the new value takes the place of the service itself. Whether the code under test asks for the alias, the prefixed alias or the class, it gets the fake, and without the binding it gets the real service. A key that is not an alias is written as before.

  The fix is in the container rather than in `@stone-js/testing`, so the same applies to any code that overrides a binding by its alias. An application that replaces an aliased service in its tests can drop any workaround that bound the class instead.

  The new test boots a real application with a class service, a `defineService` class and a `defineService` factory, each with a plain and a prefixed alias, and sends real events through `createTestApp`. The container gets its own tests for the three writers.

- 31dd389: fix(testing): `send()` answers a failure that precedes the event handler, and the kernel's `onTerminate` hook runs

  The in-memory test adapter overrode `buildRawResponse` to return `context.outgoingResponse`, and that override dropped two things the base adapter does there.

  First, the response. When a failure came before the event handler ran (a provider whose `boot()` throws, a hook that fails), the platform's adapter error handler answered by filling the raw response builder, as it does in production. The test adapter never read it: `outgoingResponse` was not set, so `client.send()` resolved `undefined`, and an assertion on `response.statusCode` died with a `TypeError` that named nothing of the real cause. `send()` now resolves an `OutgoingResponse` built from what the error handler chose (its `statusCode`, `statusMessage`, `content`). Platform-only options such as raw headers are not part of an `OutgoingResponse` and stay out. The type of `send()` always promised a response; it now delivers one.

  Second, `onTerminate`. The base adapter raises the kernel's `onTerminate` hook from `buildRawResponse` (log flush, connection close). The override never did, so a suite never ran a hook that releases a resource at the end of each event. It now runs once per `send()`, after the response is built, whether the event succeeded or failed, as it does in production.

  A suite whose `onTerminate` hook releases a resource shared between tests will now run it on every `send()`. A hook that had never run may reveal a bug of its own.

  When no adapter error handler exists for the platform, `send()` still rejects with the adapter's own "error handler is not provided" error. That message, and the loss of the original error behind it, belong to `@stone-js/core` and are not changed here.

- 9d8500b: docs(testing): say exactly when a test binding wins, and what a provider's `register()` still sees

  The docs of `createTestApp({ bindings })` and of `testBindingsProvider` said that the fake wins. They now say when: for everything resolved once the providers are registered (handlers, middleware, and a provider's `boot()`), including a service registered with `@Service({ alias })`, which the container replaces whichever of its two names the code under test asks for. A provider that resolves the service inside its own `register()` runs before the substitution and keeps the real one: resolve it in `boot()` instead.

  The new tests pin this on a real application: a fake bound by alias answers in a handler, a provider's `boot()` sees it under both names of the service, and a service no binding names stays the real one.

- 69c041a: fix(testing): the test client gives the event loop a turn on every `send()`

  `TestClient.send()` dispatches through a chain of promises with no macrotask boundary. A long run of `await app.send(...)` therefore never returned to the event loop: 3 000 sends ran in about 77 ms without a single 5 ms timer firing (15 were due), and a timer due in a millisecond waited for the whole loop to end. A test worker that cannot answer its parent's pings in time can be killed by its runner as unresponsive, with no message that points at the client.

  Each `send()` now waits one `setImmediate` before it dispatches, so timers, I/O and worker messages get their turn. It uses the `setImmediate` of `node:timers` and not the global one: a suite under `vi.useFakeTimers()` has the global replaced, and a client waiting on a fake clock would never resolve. The turn costs about 15 to 20 microseconds per `send()` (3 000 sends took 81 to 100 ms before and 138 to 147 ms after, on a loaded laptop).

  A suite that sends thousands of events in one loop stays responsive. Nothing else changes: the response is the same object the handlers produced, with the same readers.

- 3dbddcb: fix(testing): when an application file cannot be loaded, the error names the file and the way out

  `createTestApp()` discovers the application by importing its files at run time. When `@stone-js/testing` is installed in `node_modules`, Vitest leaves it as an external dependency, so that `import()` is Node's own and the files are never transformed. Node cannot parse a TypeScript, JSX or decorated file, and answers `SyntaxError: Invalid or unexpected token`: no file, no stack, no hint. A project installed from the registry met it on its first test, in 34 ms, with nothing to search for. The cause is a missing `server.deps.inline` entry, which `stone test` sets and which a workspace link gets for free, so it never showed inside this repository.

  A `SyntaxError` raised while importing an application file now becomes an error that names the file, repeats Node's message, says why it happens (the package is loaded as an external dependency, so the runner does not transform the files) and what to do: add `@stone-js/testing` to `test.server.deps.inline` in the Vitest config, or run `stone test`. The original error is kept as its `cause`, so nothing Node said is lost.

  Only a `SyntaxError` is wrapped. A module that fails to load for its own reason (it throws, a dependency is missing) reaches the caller exactly as before. Nothing changes for a project that already inlines the package.

- Updated dependencies [2d1e521]
- Updated dependencies [57a2979]
- Updated dependencies [a522a97]
- Updated dependencies [7f4a492]
- Updated dependencies [f002aaf]
- Updated dependencies [e57d8bb]
  - @stone-js/filesystem@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/browser-core@0.8.20

## 0.8.19

### Patch Changes

- de9865b: feat(testing): the decorator semantics a runner needs, published

  A project that keeps its own Vitest config, a monorepo with one shared config or an application running unit tests straight from Vitest, does not go through `stone test` and fails on the first decorated class it imports:

  ```
  SetupError: Class decorators must be used with the 2023-11 decorators proposal.
  ```

  The fix is two options, and until now they lived in a private method of a CLI command, so every such project had to rediscover them by reading our source or by hitting the error. They are published:

  ```ts
  import { defineConfig } from "vitest/config";
  import { decoratorSemantics } from "@stone-js/testing/vitest";

  export default defineConfig({
    esbuild: decoratorSemantics,
    test: { globals: true, include: ["tests/**/*.spec.ts"] },
  });
  ```

  Its own entry point, `@stone-js/testing/vitest`, because a runner config is loaded before anything else and has no business pulling the test client, the adapter and their platform peers with it. Verified on a scaffolded application: a decorated class fails under a bare `vitest run` and passes with that import and nothing else.

  `stone test` still writes the same two options into the config it generates, and keeps writing them out rather than importing them, because a CLI generating a config must not require a package the project may not have installed. The two are held together by a test on each side asserting the same value, so they cannot drift into two answers.

  This buys the decorators and nothing more. `.env.test` loaded before the runner starts, and the build's own file set handed to the test process, are what `stone test` adds on top, so an integration suite is still better off going through it.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/filesystem@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/filesystem@0.8.18
  - @stone-js/browser-core@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17

## 0.8.16

### Patch Changes

- 6d3a36e: fix: the probe escapes the API version, and a generated URL is the canonical address

  Three pilot findings, each measured before it was touched.

  - **The health probe was served under the router's global prefix** (`/v1/health`), and `/health` answered 404, where a load balancer actually looks. A probe is asked by a platform that knows no API version, and a probe that moves the day the API version does is a probe that goes dark. Routes can now say their relation to the global prefix, `prefix: string | false` on the definition (unset inherits, `false` escapes, a string replaces, per-route wins like `strict`), and both operational endpoints declare `prefix: false`. Measured on a real server under a `/v1` router: `/health` 200, `/v1/health` 404, the API untouched under `/v1`.
  - **`route.generate()` appended a trailing slash to every URL** (`/v1/openapi.json/`): an artefact of the segment loop that this router's own matching tolerates, but that a CDN, a cache or a strict gateway may treat as a different resource. Generated URLs are the canonical declared path now, root excepted.
  - **`makeIncomingHttpEvent` moved to `@stone-js/testing/http`** without its documentation following: the `createTestApp` example now states both imports, and says why `makeIncomingEvent` from the main entry is not a substitute (it builds the generic event, with no URL and no HTTP methods).

- Updated dependencies [2c11b54]
  - @stone-js/http-core@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/filesystem@0.8.16
  - @stone-js/browser-core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/http-core@0.8.15
- @stone-js/browser-core@0.8.15

## 0.8.14

### Patch Changes

- 6df78d4: feat(testing): platform-agnostic, and able to test what an application actually receives

  Three things, one theme: a test should reach for the platform it is testing, and nothing else.

  **`@stone-js/http-core` is no longer a dependency.** It was a required peer, so every project
  installed an HTTP package to run its tests: a React Native application did, a CLI one did, a worker
  did. `makeIncomingHttpEvent` now lives behind `@stone-js/testing/http` and the peer is optional. The
  main entry imports no platform package at all, verified in the emitted bundle. Measured the other way
  too: a React Native project with no HTTP package installed anywhere boots through `createTestApp` and
  resolves its route.

  **A browser or native application can be tested at all.** Dispatching `makeIncomingEvent()` into one
  failed with `event.fingerprint is not a function`, thrown from the kernel's error handler.
  `makeIncomingBrowserEvent`, behind `@stone-js/testing/browser`, builds the event those applications
  receive, and keeps schemes rather than resolving them away, so a deep link like `myapp://tasks/42`
  reaches in a test the route it reaches on a phone.

  **`blueprint` is now an override.** It was merged before the application's own modules, and
  `@StoneApp` carries the default blueprint, which sets nearly every key: anything passed through the
  option was overwritten, so it could only ever affect keys no application touched. It is merged after
  them now, which is the only ordering a test can use. This is the configuration counterpart of
  `bindings`: one replaces a service, the other replaces a value.

  ```ts
  const app = await createTestApp({ blueprint: { stone: { debug: true } } });
  ```

  **Migration is one import line**, and every starter and lab application in the repository has been
  moved: `makeIncomingHttpEvent` comes from `@stone-js/testing/http`. The two SPA starters moved further
  and now use `makeIncomingBrowserEvent`, because a browser application receives a browser event; the
  SSR and SSG ones keep the HTTP event, because they are genuinely served over HTTP.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/filesystem@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
  - @stone-js/http-core@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/http-core@0.8.10

## 0.8.9

### Patch Changes

- 97a6730: Clear the quality findings this cycle's work raised.

  Two are worth naming because they were real, not stylistic. An authorization failure built its message
  with `String(subject)`, so refusing a class or an instance said `Not allowed to read [object Object]`
  — an error that names nothing. And two regular expressions could be made super-linear by their own
  input: a trailing-slash strip in the test-module scan, and the declaration-rewriting pattern in the
  shared build, both rewritten so no input can force them to backtrack.

  The rest is shape: the SSG segment parser split into three named readers instead of one function
  holding every case, a nested ternary unfolded in the OpenAPI plugin, a duplicated directory walk
  shared in the build config, an escaped pattern read as `String.raw`, and a rejection path turned into
  a single exit so the error is raised where its message lives.

  `CORSHeadersMiddleware` and `MetaCORSHeadersMiddleware` are **removed**. They were deprecated with a
  documented replacement (`@Cors()` or `corsBlueprint`, the two ways a module is enabled), nothing in
  the framework used them, and a deprecated third activation path is worth deleting rather than keeping
  around to trip over.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- 2ed390b: `stone test` spawns the runner, and pins the decorator semantics the framework runs on.

  Verified against a real application rather than a mock, which surfaced two defects in the first
  design. Importing Vitest's Node API joined two module graphs: this package is bundled, so a runner it
  does not depend on was bundled with it and broke with `esbuildVersion is not defined` — nothing to do
  with the project's tests, and reported as "Vitest is not installed", which was false. The runner is
  now a child process, resolved from the project: it owns its exit code and its watch loop, and a
  missing binary is diagnosed by looking for it rather than by catching an import.

  The generated config lands in `.stone/vitest.config.mjs`, readable when a run surprises you, and it
  pins TC39 stage-3 decorators for the transform. A project's `tsconfig.json` keeps
  `experimentalDecorators: true`, which is what TypeScript's checker wants and what the build overrides
  with Babel `version: '2023-11'` afterwards. A test runner transpiles instead of building, so without
  this it emitted the legacy form and every decorated class failed to boot. Class fields are pinned to
  the same spec semantics the build uses.

  `@stone-js/testing` also stops crashing when an application produces no response: attaching the body
  readers to a non-object threw inside the harness and buried the real reason.

- 2ed390b: Boot the real application in a test without listing it, and read its response.

  `createTestApp()` now discovers the app from `app/**` instead of requiring a hand-written module
  list. A list drifts, and it drifts silently: a forgotten handler answers 404 and reads as a routing
  bug, a forgotten `@Configuration` makes a whole suite validate behaviour production does not have.
  Which files count is decided by `@stone-js/filesystem`, the same definition the CLI uses, so a suite
  cannot boot a different application than the one that ships. Listing modules stays possible, for a
  test that deliberately runs a slice of the app.

  Also new: `bindings` substitutes container registrations (a fake repository, a fixed clock) through a
  real provider, so the code under test resolves the fake exactly as it resolves the real one;
  `envFile` loads `.env.test` before booting; and the response exposes `json()`, `text()` and `html()`,
  because `content` is the wire payload and every project was writing the same parsing helper. A
  rendered page is asserted with `html()` like any other response, with no assertion library bundled
  here on purpose.

  `@stone-js/filesystem` gains `appModuleFiles()` and `DEFAULT_APP_MODULES_PATTERN`, the one definition
  of an application's source files. `@stone-js/core` now re-exports `BindingValue` alongside
  `IContainer`, so a module registering something on the container can name what it may bind.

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
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/http-core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/http-core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/http-core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/http-core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/http-core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/http-core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/http-core@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/http-core@0.8.1

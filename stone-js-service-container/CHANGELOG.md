# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- f9fd932: fix(service-container): a resolution failure keeps its cause and names the service that could not be built

  When a service could not be built, the container threw a new `ContainerError` with the message of the original one and nothing else. The original error, its class and its stack were gone, so a constructor that failed for its own reasons (a refused connection, a bad option) reached the application as one more "Failed to resolve binding". Each level of dependency added the same words again, and none of them named the class whose constructor had asked for the key that was missing:

  ```
  Failed to resolve binding: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'apnsClient' from the service container.
  ```

  A forgotten registration therefore showed up as a 500 on every route that touched the service, and was found by reading the code.

  Behaviour change (the text of the error).

  - A `ContainerError` raised because a service could not be built now has a `cause`: the error the constructor or the factory threw, as it was thrown. Where it was not an `Error`, the message now says what was thrown instead of "undefined".
  - The message names the service being built, one level per service, so the chain reads from the service that was asked for down to the key nobody registered:

  ```
  Failed to resolve binding while building OrderService: Failed to resolve binding while building PushNotifier: Failed to resolve a binding with a key of type string with a value of 'apnsClient' from the service container.
  ```

  A service bound with `autoBinding` is named after its class; one bound with `singleton` or `binding` is named after its key. `ContainerError` takes an optional third argument (`{ cause, consumer }`) and exposes `consumer`; a `Singleton` or a `Factory` created without a label fails with the same message as before. An application that matched on the old text of the message should match on `error.cause` or on the key instead.

- 2d1e521: fix(core): a status code of 0, live configurations, hooks that fired twice, and four smaller defects of the core, the router, the filesystem and the container

  Each defect below was reproduced with a failing test first, on a real kernel or a real application, and the test passes with the fix.

  **A response with `statusCode: 0` was wrapped as content (`@stone-js/core`).** The kernel decided whether a handler returned a response by testing `statusCode` for emptiness, and `0` counts as empty. A platform that uses `0` for a successful response (a command line adapter, an exit code) got `{ content: { statusCode: 0, ... } }` back. A `0` is now a status code like any other.

  **A live configuration changed the Blueprint of every later event (`@stone-js/core`).** `@Configuration({ live: true })` and `defineConfig(fn, { live: true })` ran against the Blueprint the process shares, so what one event wrote was seen by all the following events of the same process (an adapter that serves several events keeps one Blueprint). The kernel now gives each event its own copy of the Blueprint, taken only when the application declares a live configuration, and the live configurations write to that copy. The process Blueprint is no longer touched. The Blueprint is not frozen and no key changed. Note that `stone.kernel.middleware` and `stone.kernel.lifecycleHooks` are read when the kernel is built, so a live configuration that edits them never applied to the current event and, by accident, applied from the second event onwards, adding its entries again each time. That accident is gone.

  **Response and error hooks fired twice (`@stone-js/core`).** `onPreparingResponse` and `onExecutingErrorHandler` ran a second time when the response of a handler went through the response resolver twice, or when an error handler failed and its error was routed again. A response and an error are now announced to the lifecycle hooks once per event, whatever the number of times they travel through the kernel.

  **An error handler that names no error was silently inert (`@stone-js/core`).** `@ErrorHandler()` without `error`, `defineErrorHandler(handler)` and their adapter counterparts registered a handler that never matched anything. The startup now stops with a `SetupError` that names the handler and says what is missing.

  **A factory service ignored `singleton: false`, and a failing listener was logged as `[object Object]` (`@stone-js/core`).** A service declared as a factory was always bound as a singleton. It now honours `singleton: false` like a class does. A listener or a subscriber that throws is now logged with its name instead of `[object Object]`.

  **The static text of a route was a regular expression (`@stone-js/router`).** A dot, a plus, a parenthesis or any other character that has a meaning in a regular expression, written in a path (`/file.json`, `/c++`, `/v1.0/users`) or in a domain, was interpreted as one: `/file.json` also answered `/fileXjson`, and `/c++` could not even be compiled. The static text of a path segment, the text before a parameter and the domain are now matched as text. Construction and matching cost the same within measurement noise.

  **A disk deleted its own root (`@stone-js/filesystem`).** `delete('.')`, `delete('')`, `delete('./')` or `delete('docs/..')` resolved to the root of the disk and removed it. A disk now refuses with a `FilesystemError`.

  **An alias replaced a binding silently (`@stone-js/service-container`).** `container.alias(key, 'name')` with a name that already identified another binding, or was the alias of another key, replaced it without a word, so one service answered for another. It now throws a `ContainerError` of type `alias_conflict` (`ContainerError.ALIAS_CONFLICT_TYPE`). Aliasing the same key to the same name again is still allowed, and a request is validated as a whole, so a conflict leaves no alias half registered.

  **A notice declared twice was subscribed twice (`@stone-js/notifications`).** It relied on the silent override above. A notice named twice is now subscribed once.

  **README examples that did not run (`@stone-js/pipeline`, `@stone-js/service-container`).** `.through([f1, f2])`, `.pipe(v => v + 1)` with a pipe that does not call `next`, `new Container()`, `make('Logger')` after `autoBinding(Logger)` and `resolve('Logger', true)` failed or answered something else than the page said. The READMEs now show what the code does (the pipes are separate arguments, a lower priority number runs first and the default is 10, `Container.create()`, the key of an implicit binding is the class), and a spec runs the examples as written. The comment of `buildSortedPipes` that described the opposite order is corrected. No behavior of the pipeline changed.

  An application that declared a live configuration, relied on a character such as `.` or `+` acting as a pattern in a route, aliased one name to two services, or registered an error handler without `error` should read the matching paragraph. No exported name changed; `ContainerError.ALIAS_CONFLICT_TYPE` is a new static constant.

- 57a2979: fix(modules): no state kept between events, a declaration nothing reads is refused, and the limits left open are closed

  The follow-ups of the 0.9.0 audit. Each change below is covered by a test that runs the real kernel (or the real adapter on a real event), and was red before the change.

  **A module kept state in the process, and one event could use what another had booted.** The kernel and the container are built for each event, so a static field set by "the last event that booted" belongs to nobody. Removed: `EventBusManager.setInstance` and `getInstance`; `CacheManager.setInstance` and `getInstance`; `I18nManager.setInstance` and `getInstance` and the standalone `t()` helper; the static managers of `@stone-js/queue` (`QueueManager`, `JobRegistry`), `@stone-js/notifications` and `@stone-js/rate-limit`; `NativeRuntime.current` and `share` in `@stone-js/use-react-native`; `ReactRuntime.instance` and `UseReactServiceProvider.boot` in `@stone-js/use-react`. A manager lives in the container of its event and nowhere else. `@Snapshot` wrote the data one request loaded into the snapshot of another request running at the same time (a user's data rendered into another user's page); it now writes into the snapshot of its own event. `@Cacheable`, `@CacheEvict` and `@CachePut` wrote into the cache of whichever event booted last; they now use the cache of the event their service was built for. `@stone-js/service-container` adds `containerOf(instance)` for that (re-exported by `@stone-js/core`).

  **`@stone-js/realtime` keeps `RealtimeManager.setInstance` and `getInstance`.** The two WebSocket adapters read it because an adapter has no container of its own. This is recorded for after 1.0.0, not fixed.

  **A decorator that nothing reads is refused at start.** `@Protect`, `@Can`, `@Validate`, `@Throttle` and `@Returns` are read by a route middleware. On the one handler of an application with no router nothing read them, and the application served the handler unguarded, unvalidated, unthrottled or unshaped. Each module now throws a `SetupError` that names the handler, the declaration and the router to enable.

  **A route and its handler both hold.** `ProtectRouteMiddleware` read `@Protect` of the handler only when the route declared no `auth`, so a controller under `auth: 'admin'` with `@Protect('write')` on a method asked for `admin` alone. The two now add up: the scopes are the union, and a bare `true` only says "signed in".

  **A signed upload says what it accepts.** A URL signed with no type and no size lets whoever holds it upload anything of any size until it expires. `temporaryUploadUrl()` now requires `contentType` and `contentLength` on the S3, Google Cloud Storage and Azure Blob drivers, and refuses a call without them with a `CloudFileError` that says what to declare. S3 signs both as before; Google Cloud Storage now signs the size as `x-goog-content-length-range` and returns that header; Azure cannot bind either in a SAS, so it requires them for a portable call and leaves the check to `stat()` after the upload.

  **`useOn()` of the router no longer writes into the Blueprint.** It added its middleware to the route definition objects, which every event of the process shares, so each event built its routes from the middleware of every event before it; and it found the route by name, which for a GET route is its HEAD twin, so the middleware never reached the GET route of the event that asked. It now attaches to every route that carries the name, on the router of the event.

  **An alias of an alias resolves.** `container.alias(a, b)` where `b` is itself an alias was accepted and the first `make()` failed. The final key is resolved where the alias is made, and a loop throws a `ContainerError`.

  **The telemetry exporter is flushed when the adapter stops.** `flush()` existed and nothing called it, so a buffering exporter lost what it held at shutdown. `@stone-js/telemetry` registers an `onStop` hook that flushes it, waits two seconds at most, and never fails the shutdown.

  **A `stone.http.body.limit` that is not a size is an error on every HTTP adapter.** Node, Lambda, Tencent SCF and Cloud Functions read `bytes.parse(value) ?? 100000`, so `'a lot'` became 100000 bytes without a word, while Fetch, Azure and Alibaba already raised a `SetupError`. All seven now answer `500` and the log names the key. On Cloud Functions the Functions Framework has read the body before the function runs, so the platform's limit is the one that applies, and the documentation now says so.

  **MCP.** A request whose `Origin` has the host and port of the request is the site calling its own endpoint: it passes without an entry in `stone.mcp.allowedOrigins`. The text of a failed tool stays generic for an unplanned error and is shown for an error that declares a client status; the `agent-superpowers` starter declares `statusCode = 422`.

  **Documentation.** A refused notification dispatch is `queued: false` with a failed outcome per channel (the page said `queued: true`); a secret hides every cookie that is not signed; a request line that names another origin is a `400`; the Fetch, Azure and Alibaba pages no longer say they apply no size limit, and say a multipart body is not parsed; the CLI reference says what `stone export` configs need to resolve.

  ## Breaking

  - `EventBusManager`, `CacheManager`, `I18nManager`. Before: `setInstance()` and `getInstance()` gave the manager of the last event that booted. After: ask the container, `constructor ({ eventBus })`, `container.make('eventBus')`, `constructor ({ i18n })`.
  - `t()` of `@stone-js/i18n`. Before: `t('key')` read the process-wide manager. After: inject `{ i18n }` and call `this.i18n.forNamespace(ns).t('key')`, or use the translator of the event.
  - `translatorFor(event)`. Before: an event with no translator got the process manager. After: it throws an `I18nError` that names `SetLocaleMiddleware`; add the middleware.
  - `QueueManager`, `JobRegistry`, `NotificationManager`, `RateLimitManager`. Before: a static held the last manager built. After: the statics are gone; take the manager from the container.
  - `NativeRuntime.current` and `share()`, `ReactRuntime.instance`, `UseReactServiceProvider.boot`. Before: a process-wide runtime. After: gone; the runtime is in the container of the event.
  - `@Cacheable`, `@CacheEvict`, `@CachePut`, `@Snapshot`. Before: they used the cache or the runtime of the last event that booted, and `@Snapshot` answered `undefined` without running the method when there was none. After: they use the one of the container that built their service, and a service no container built simply runs.
  - `@Protect`, `@Can`, `@Validate`, `@Throttle`, `@Returns` on the one handler of an application with no router. Before: the application started and the declaration did nothing. After: it throws a `SetupError` at start; enable the router, or remove the declaration.
  - `@Protect` on a handler under a route that has `auth`. Before: the handler's scopes were ignored. After: the scopes of the two add up, so a handler that relied on its own scopes being ignored now needs what the route asks for as well.
  - `temporaryUploadUrl(path, options)`. Before: `contentType` and `contentLength` were optional and an upload URL could be signed with neither. After: both are required, and a call without them throws a `CloudFileError`; pass `{ contentType: 'image/png', contentLength: file.size }`. In `@stone-js/filesystem` the two fields of `TemporaryUploadUrlOptions` are now required, which is a compile error for a call that left them out.
  - Google Cloud Storage signed uploads. Before: the size was not signed. After: the URL signs `x-goog-content-length-range` and the headers returned with it must be sent by the client.
  - `router.useOn(name, middleware)`. Before: the middleware was added to the definitions of the Blueprint and could reach routes of later events. After: it is attached to the routes of the router that called it, every route carrying the name.
  - `container.alias(alias, target)`. Before: an alias of an alias was accepted and failed at the first `make()`. After: it resolves to the final key, and an alias that loops, or points at itself, throws a `ContainerError`.
  - `stone.http.body.limit` with a value that is not a size, on Node, Lambda, Tencent SCF and Cloud Functions. Before: the limit became `100000` bytes silently. After: every request answers `500` and the log names the key; write a number of bytes or a size such as `'2mb'`.
  - `stone.http.cookie.secret` set on an application that already has cookies. Before: a cookie that was not signed was read as a plain value. After: it reads as absent, including one set by client-side code and one set before the secret was enabled; read those in the browser, and expect users to sign in again once.
  - A request path that starts with `//` or `/\`. Before: it was read as a host. After: it is a `400` on every HTTP adapter, and no setting allows it.
  - `stone.http.allowMethodOverride`. Before: `true` by default. After: `false` by default (an opt-in), set it to `true` to keep the override of a form; the key is also now read by Lambda and Tencent SCF.
  - `getServerContent` of `@stone-js/use-react`. Before: it returned a string. After: it returns a `Promise<string>`; `await` it.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a5c116e: fix(service-container): a binding written through an alias replaces what the alias names

  `createTestApp({ bindings })` could not replace a service registered with an alias. `@Service({ alias })` and `defineService(..., { alias })` register the service once and make the alias point at it, and the container resolves an alias before anything else. A test binding is written with `container.instance(name, value)`, which stored the value under the alias name itself: a second entry that nothing could ever read, because reading goes through the alias to the service. The real service answered, the fake was ignored, and the test passed or failed for the wrong reason.

  Reading and writing now agree. `instance()`, `singleton()` and `binding()` resolve an alias to the binding it names before they write, so the new value takes the place of the service itself. Whether the code under test asks for the alias, the prefixed alias or the class, it gets the fake, and without the binding it gets the real service. A key that is not an alias is written as before.

  The fix is in the container rather than in `@stone-js/testing`, so the same applies to any code that overrides a binding by its alias. An application that replaces an aliased service in its tests can drop any workaround that bound the class instead.

  The new test boots a real application with a class service, a `defineService` class and a `defineService` factory, each with a plain and a prefixed alias, and sends real events through `createTestApp`. The container gets its own tests for the three writers.

## 0.8.20

## 0.8.19

## 0.8.18

## 0.8.17

## 0.8.16

## 0.8.15

## 0.8.14

## 0.8.13

## 0.8.12

## 0.8.11

## 0.8.10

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

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3

## 0.8.2

## 0.8.1

All notable changes to the "Stone.js Service container" extension will be documented in this file.

## Unreleased

## [0.1.3](https://github.com/stone-foundation/stone-js-service-container/compare/v0.1.2...v0.1.3) (2026-06-12)

### Bug Fixes

- replace Object.hasOwn syntax to ensure compatibility with older … ([#34](https://github.com/stone-foundation/stone-js-service-container/issues/34)) ([92b426a](https://github.com/stone-foundation/stone-js-service-container/commit/92b426a33a7eaa5f165d3259f4fe6ce28d239c9b))

## [0.1.2](https://github.com/stone-foundation/stone-js-service-container/compare/v0.1.1...v0.1.2) (2025-07-19)

### Bug Fixes

- extracts interfaces (IContainer, IBinding) to improve code abstraction and reduce circular dependencies ([#21](https://github.com/stone-foundation/stone-js-service-container/issues/21)) ([ab31931](https://github.com/stone-foundation/stone-js-service-container/commit/ab31931e2e54437b6c46e748ce76724552d05a36))

## [0.1.1](https://github.com/stone-foundation/stone-js-service-container/compare/v0.1.0...v0.1.1) (2025-06-12)

### Miscellaneous Chores

- migrate to stone-foundation, integrate sonar cloud and add security policy ([#16](https://github.com/stone-foundation/stone-js-service-container/issues/16)) ([b23c6dc](https://github.com/stone-foundation/stone-js-service-container/commit/b23c6dc962dcf30abb2b575b8424646c99ea2c9d))

## [0.1.0](https://github.com/stone-foundation/stone-js-service-container/compare/v0.0.44...v0.1.0) (2025-05-12)

### Features

- fix proxy issue and change the license to MIT ([0a34b2a](https://github.com/stone-foundation/stone-js-service-container/commit/0a34b2a7bbc717ca808ccc9b15f0b1794b6d1d46))

## [0.0.44](https://github.com/stone-foundation/stone-js-service-container/compare/v0.0.43...v0.0.44) (2025-01-04)

### Miscellaneous Chores

- update container's make method return type ([020e91c](https://github.com/stone-foundation/stone-js-service-container/commit/020e91c7b464b5fa785c869702b6bef84b206d51))

## [0.0.43](https://github.com/stone-foundation/stone-js-service-container/compare/v0.0.42...v0.0.43) (2024-11-19)

### Miscellaneous Chores

- remove register, asAlias API, add create factory method and make constructor private ([1cb7f6d](https://github.com/stone-foundation/stone-js-service-container/commit/1cb7f6dac6e15193d4bf42125eca5f5db5f771b5))

## [0.0.42](https://github.com/stone-foundation/stone-js-service-container/compare/v0.0.4...v0.0.42) (2024-11-16)

### Miscellaneous Chores

- add rollup plugin to bundle types ([0ff9b91](https://github.com/stone-foundation/stone-js-service-container/commit/0ff9b9142bca163f80869df46a66780942ea289c))

## [0.0.4](https://github.com/stone-foundation/stone-js-service-container/compare/v0.0.2...v0.0.4) (2024-11-14)

### Documentation

- improve documentation ([d107e53](https://github.com/stone-foundation/stone-js-service-container/commit/d107e53cee1123db0ac4e6e4969717095de089cd))

## 0.0.2 (2024-11-13)

### Features

- implement service container ([9c0969a](https://github.com/stone-foundation/stone-js-service-container/commit/9c0969a4246c13739f0f1d6c59c60d8e05f0518f))

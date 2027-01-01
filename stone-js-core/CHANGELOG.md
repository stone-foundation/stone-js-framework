# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 9db4d2c: feat(core): the start writes which adapter was kept and why (SJ-70)

  When several adapters are registered, the core keeps one: the only one, else the one marked `current: true`, else the alias that was requested, else the platform that was requested, else the one marked `default: true`. A developer who found the wrong adapter running had nothing to read. The selection now writes one line at the `info` level, for example `` Adapter selected: node_http, it is marked `default: true` and the requested platform "aws_lambda" matches no adapter. `` The default log level is `error`, so the line is silent until the level is `info`. An application with a single adapter has no choice to explain and writes nothing. The selection itself is unchanged, and the line says nothing about a platform: it names the alias or the platform the adapter carries, as data.

  The pilot (SJ-70) asked for the opposite of what this documents: an adapter marked `default: true` that loses to the runtime it finds itself in. That stays refused, by design: an explicit default wins over detection everywhere, because a rule that depends on where the code runs is a rule nobody can read from the code. The documentation says so in the adapters page, in the superposition page, in the README of `@stone-js/node-http-adapter` and in the adapters skill of `@stone-js/mcp-dev`: `default: true` chooses the adapter everywhere, including in a runtime where another adapter would have marked itself the default, and to run different adapters in different environments the default goes in the configuration of each environment. The skill also listed the platform before the alias; the core reads the alias first, and the skill now says so.

- 800d94a: fix(core): booting an application leaves the blueprint constants of its modules untouched

  A module exports its blueprint as a constant (`nodeHttpAdapterBlueprint`, `fetchAdapterBlueprint`, `routerBlueprint`...) and an imperative application receives it by value: `defineStoneApp(options, [routerBlueprint, nodeHttpAdapterBlueprint])`. `StoneFactory` handed those objects to its blueprint store as they were, so every write made during the build went into the constant itself. Two writes were observed:

  - Adding adapter middleware (`defineAdapterMiddleware`, `@AdapterMiddleware`, a platform adding its response middleware) appended to `adapters[0].middleware` of the adapter constant. One boot of the Fetch adapter turned its 2 middleware into 3, a second boot into 4.
  - The Node HTTP adapter makes itself the default adapter by setting `default = true` on its entry of `stone.adapters`. That entry was the constant's own, so the constant stayed `default: true` for the rest of the process.

  The constant being shared by the whole process, the damage was not confined to the application that booted. A second application in the same process, or a second boot of the same one, started from the rewritten constant and ran the adapter middleware of the applications booted before it.

  `StoneFactory` now gives the store a copy of each module's blueprint (the plain objects and arrays are copied, functions and classes are kept as they are), including the blueprint a `@StoneApp` class carries. Every write that follows lands on the application's own copy, whoever makes it, so the adapters, the router and the third-party modules did not need to change. Nothing about the build changes for the application being booted: it sees the same configuration, in the same order and with the same priorities. An application built with `defineStoneApp` or `@StoneApp` behaves as before; what changes is that the constants it was built from are no longer rewritten.

  The new test boots the same imperative application three times, and three different ones, with the real factory, blueprint build, kernel and a real adapter. It checks that every blueprint constant is deeply equal to a copy taken before the first boot, and that no application runs another one's adapter middleware.

- c1b49e7: refactor(core): the kernel no longer knows a URL, and no longer names an event `request`

  Two words of a platform were left in the kernel, which is meant to know none: `urlFingerprint(method, url)` took a `URL`, and the kernel bound every incoming event twice, as `event` and as `request`. A command, a queue message and a scheduled tick are events, not requests, and none of them has a URL.

  - `urlFingerprint` is no longer exported by `@stone-js/core`. Its only two callers each build the same string themselves now, in `IncomingHttpEvent.fingerprint()` and `IncomingBrowserEvent.fingerprint()`: the method and the path with its query string, base64-encoded. The identity the generic `IncomingEvent.fingerprint()` builds is unchanged. The two platforms still cannot disagree about what identifies a page, which is what the shared function was for (a server render and its hydration keying on different strings made the page refetch what it had been sent): `@stone-js/testing` now builds a real HTTP event and a real browser event for the same page, for paths with a query string, accents and non-latin characters, and requires the two fingerprints to be equal.
  - The kernel binds the incoming event as `event` and nothing else. `container.make('request')` still works exactly as before in the contexts where the word is true: `@stone-js/http-core` registers `HttpRequestAliasHook` on `onEvent` in `httpCoreBlueprint`, which every HTTP adapter starts from, and the browser and React Native adapters register `BrowserRequestAliasHook` (new in `@stone-js/browser-core`). It is the same object as `event`, bound before any hook or middleware the application adds. In a context that is neither (a command line, a queue worker) `request` is no longer bound, and an application that asked for it there was asking for a word that was never true.

  `@stone-js/testing` gains a spec per case, on real applications booted through the full kernel: the alias in an HTTP application, ahead of the application's own `onEvent` hook, on every event and not the first; the alias in a browser application; and the absence of it where nothing registers it. Run against the previous kernel, the last one fails.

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

- b3675c0: fix(testing): decorated classes work under plain vitest and `stone test` on Vite 6, 7 and 8

  A test runner transpiles instead of building, so it has to be told to emit TC39 decorators (the form Stone.js reads through `Symbol.metadata`). Until now that was an `esbuild` option, which Vite 6 and 7 honour. Vite 8 replaced esbuild with Oxc, which ignores that option and cannot emit this form at all, so every decorated class failed with the "legacy decorator" error, under `stone test` and under plain `vitest` alike.

  - `@stone-js/testing/vitest` now exports `decoratorsPlugin()`, a Vite plugin that lowers the decorators of TypeScript files with esbuild before the bundler sees them. It is the same transformer and the same semantics Vite 6 and 7 used, so it works on every Vite version. `decoratorSemantics` stays for a project that is on Vite 6 or 7 and prefers the option. `@stone-js/testing` now depends on `esbuild`.
  - `stone test` uses the plugin when the project has a version of `@stone-js/testing` that publishes it, and falls back to the `esbuild` option otherwise.
  - The error a legacy-form decorator throws no longer tells you to run the suite with `stone test` (which is what had just failed). It names the cause and the two fixes: `decoratorsPlugin()` on any Vite, or the `esbuild` option on Vite 6 and 7. The class, method and field forms now share one message instead of two stale copies.

  A project on Vite 8 should upgrade `@stone-js/testing` and `@stone-js/cli`; with plain `vitest`, add `plugins: [decoratorsPlugin()]` to the config.

  The new tests transform a file that uses the framework's real `@Service` decorator, import the output and read its metadata, and load the generated `stone test` config in a real Node process.

- 253cf8f: feat(core,router): the errors that stop an application at start carry a stable `code` and a pointer to the documentation

  A mistake that stops an application at start was an error message and nothing a program could rely on: a person read it, and a tool (an assistant, a CI log parser, `stone check`) had to match on the wording. Seven errors now carry a `code`, and a `metadata` with `docs` (the documentation page that explains it) and `where` (the blueprint key, the route or the decorated member it is about). `RuntimeError` already had both fields, so no public name changes.

  | Code                           | Raised when                                                              |
  | ------------------------------ | ------------------------------------------------------------------------ |
  | `STONE_NO_ADAPTER_RESOLVER`    | the application registers no adapter, or several and none is the default |
  | `STONE_NO_ADAPTER`             | the adapter that was selected resolves to nothing                        |
  | `STONE_NO_EVENT_HANDLER`       | no main event handler is declared                                        |
  | `STONE_LEGACY_DECORATORS`      | a decorator is called in the legacy form (a transformer set to emit it)  |
  | `STONE_ROUTER_DUPLICATE_ROUTE` | two routes share a method, a path, a domain and a protocol               |
  | `STONE_ROUTER_NO_HANDLER`      | a route declares neither an action nor a `redirect`                      |
  | `STONE_ROUTER_INVALID_METHOD`  | a route answers a verb that HTTP does not have                           |

  The messages say what to do as well as what is wrong. "No adapter resolver provided" now adds that it is missing when the application registers no adapter or registers several and marks none as the default, and "No main event handler found" names the two ways to declare one. The kernel stays agnostic: these messages name the adapter, the handler and the decorator, never a platform. The duplicate-route error also lists the two declaring handlers in `metadata.declaredBy`.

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

- 10e9121: refactor(router): fix the typos, drop what only tests used, and give each name one meaning

  - `defineEventHandler` of the router is `defineRouteHandler`. The core has its own `defineEventHandler`, and two exports of the same name that do different things are one too many.
  - The method decorator `@Page` and `PageOptions` of the router are removed. Nothing used them but tests; the real `@Page` (a React page component) lives in `@stone-js/use-react-core` and is untouched.
  - `KeyRouterError` is merged into `KeyRoutingError`, which `KeyRouter` now throws with the same messages. Two classes for one failure is one too many.
  - `DispacheClass`, `DispacherType` and `IDispacher` lose their typos.
  - The router's `CommandOptions` is `RouterCommandOptions`, because `@stone-js/node-cli-adapter` exports a different `CommandOptions`.
  - The class `MethodNotAllowedError` is `RouteMethodNotAllowedError`, because `@stone-js/http-core` exports an error of the same name. Its `name` stays `'MethodNotAllowedError'` on purpose: that is the key an error handler registers under and the name the HTTP layer maps to 405, so a handler or an error page written for it keeps working.
  - `BindingKey` and `BindingValue` were declared again in the router, identical to the container's. The router imports them from `@stone-js/core`, which now re-exports `BindingKey` next to `BindingValue`.

  ### Breaking

  - Before: `defineEventHandler` imported from `@stone-js/router`. After: `defineRouteHandler`.
  - Before: `@Page(...)` and `PageOptions` from `@stone-js/router`. After: removed. Declare the route with `@Get`, `@Post`, ... or `defineRoutes`.
  - Before: `new KeyRouterError(...)` or a handler registered for `KeyRouterError`. After: `KeyRoutingError`, same messages.
  - Before: `DispacheClass`, `DispacherType`, `IDispacher`. After: `DispatchClass`, `DispatcherType`, `IDispatcher`.
  - Before: `CommandOptions` imported from `@stone-js/router`. After: `RouterCommandOptions`.
  - Before: `MethodNotAllowedError` imported from `@stone-js/router`. After: `RouteMethodNotAllowedError` (its `name` is still `'MethodNotAllowedError'`).
  - Before: `BindingKey` and `BindingValue` imported from `@stone-js/router`. After: import them from `@stone-js/core`.

- 23d332c: refactor(core): `@Stone` and `defineStone` are deprecated, and no starter, example or page teaches them

  `@Stone` and `defineStone` are pure aliases of `@Service` and `defineService`: same behaviour, same options. Two names for one thing is what the freeze removes. Both stay exported and are marked `@deprecated` with the replacement named; they are removed in 1.0.0. The `@Stone` JSDoc also showed an `@Injectable` example that does not exist; it is replaced.

  The starters, the lab, the `@stone-js/use-react` README and the documentation now use `Service` and `defineService`.

  ### Breaking

  - Before: `@Stone({ alias: 'users' })` and `defineStone(UserRepository, { alias: 'users' })`. After: `@Service({ alias: 'users' })` and `defineService(UserRepository, { alias: 'users' })`. The old forms keep working until 1.0.0.

- a522a97: refactor(core,http-core,env,realtime): remove the keys nothing read, and the two deprecations

  A configuration key that a package declares and nothing reads is a promise the framework does not keep: setting it changes nothing, and the application learns so in production. Each key below was found by searching the sources for a reader, and each is gone from the defaults, the types, the documentation and the starters.

  The two keys that were deprecated since 0.8 are removed rather than carried into 0.9: the 0.9 line is the one that freezes the contract.

  ### Breaking

  - Before: `stone.timezone`, `stone.locale` and `stone.fallback_locale` were declared by the core blueprint. After: gone. The locale and the time zone of an application belong to `@stone-js/i18n`, under `stone.i18n`.
  - Before: `stone.logger.useColors`. After: gone; the logger options that something reads (`level`, `useTimestamp`, `resolver`) stay.
  - Before: `stone.http.hosts.trustedPattern`, `stone.http.hosts.onlySubdomain`, `stone.http.cache`, `stone.http.subdomain.offset` and `stone.http.files.extensions` were declared. After: gone. They looked like checks on the host or on the files of a request that were never made. `stone.http.hosts.trusted` and `stone.http.proxies` are unchanged.
  - Before: `stone.http.body.defaultType`. After: gone. The type of a body is the one the request declares in its `Content-Type`, never one the application guesses.
  - Before: the options type of `@stone-js/env` declared `tld` and `protocol`, which no read ever looked at. After: they are gone from the type; a call that passes them is a type error, and its behavior does not change.
  - Before: `import { clearCache } from '@stone-js/env'`. After: no export. Nothing is kept between two reads of the environment, so there is nothing to clear.
  - Before: `stone.realtime.url` (and `@Realtime({ url })`) was the address a browser connects to, and was deprecated in favor of `clientUrl`. After: `stone.realtime.clientUrl` (and `@Realtime({ clientUrl })`). A realtime client configured with only `url` is refused, with an error that says the key was renamed `stone.realtime.clientUrl`. A connection's own `url` (the address of its Redis) is unchanged.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a522a97: refactor(core,router): the core knows two middleware layers, and a module declares its own

  The core named the layers of every package (`'app' | 'kernel' | 'router'`) and mapped each to a blueprint key, so the core carried the vocabulary of the router, which it must not know. The core now declares `app` and `kernel` through the interface `MiddlewareLayers`, and a package that owns a pipeline adds its layer by declaration merging: the router declares `router`. The middleware of a layer other than `app` lives in `stone.<layer>.middleware`, which is where the router already kept it, so nothing changes at run time.

  `MiddlewareOptions.layer` is typed `MiddlewareLayer`, the keys of `MiddlewareLayers`, so a layer nobody declared is a type error and not a middleware that silently never runs. The default layer is unchanged (`app`, read from `stone.middleware`).

  ### Breaking

  - Before: `layer?: 'app' | 'kernel' | 'router'` in the types of `@stone-js/core`, so `@Middleware({ layer: 'router' })` compiled with the core alone. After: `layer?: MiddlewareLayer`; `'router'` compiles for a program that imports `@stone-js/router`, which declares it. A package with its own pipeline declares its layer with `declare module '@stone-js/core' { interface MiddlewareLayers { mine: 'stone.mine.middleware' } }`.

- 541a050: docs(core): say what `@Middleware()` does without `global: true`

  The documentation of `MiddlewareOptions.layer` said that the default layer, `app`, runs "for every event". It does not. A `@Middleware()` class is declared and bound in the container, under its class and its aliases, so a route or a group can name it in its `middleware` option. Nothing executes it until a route attaches it. A middleware that must run for every event is declared with `global: true` (or `layer: 'kernel'`).

  Only the comment changes. The behaviour is the one that has always been there and is intended: the decorator says "this class is a middleware", and the developer decides where to use it.

- 54929ef: refactor: one copy of each piece of plumbing that four packages exported (#245)

  Several helpers were copied word for word into more than one package, and each copy was public. A public copy is a promise made once per package: `resolveModuleDefault` was exported by `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` and `@stone-js/realtime`, identical down to the body, and the same fault in one would have had to be fixed in four.

  - `resolveModuleDefault` (the `mod.default ?? mod` that every lazy `import('ioredis')`, `import('ws')` and `import('js-yaml')` goes through) is exported once, by `@stone-js/core`. The four modules import it from there, which they already depend on.
  - The method override of `@stone-js/node-http-adapter` and `@stone-js/gcp-cloud-functions-http-adapter` applied the same rule as `resolveHttpMethodOverride` in `@stone-js/http-core`, which the Lambda and Tencent adapters already call. Both now read the three things the rule needs from a Node request and call it, so the rule is written once. Behaviour is unchanged.
  - `@stone-js/cli` no longer exports its own `getFileHash`, a copy of the one in `@stone-js/filesystem`, which it already imports from. (`dirPath` is not a copy: it resolves a path relative to the file it is written in, so each package needs its own.)
  - The request-normalising helpers of `@stone-js/alibaba-fc-http-adapter` keep their names, which they share with `@stone-js/http-core`'s, and cannot be shared: they read Alibaba FC's plain request object, `http-core`'s read a Web request. The file now says so, and that they are in the `[internal]` tier of the surface.

  Breaking: Before, `resolveModuleDefault` could be imported from `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` or `@stone-js/realtime`, and `getFileHash` from `@stone-js/cli`. After, import `resolveModuleDefault` from `@stone-js/core` and `getFileHash` from `@stone-js/filesystem`. Nothing documents these as public API.

- 73fd240: fix(core): a provider is booted once per container, not once per event

  A provider has two steps: `register()` and `boot()`. The kernel deduplicated `register()` by provider instance (`Kernel.registerProviders`) and left `boot()` to run on every event (`Kernel.onHandlingEvent` calls `bootProviders`). Where each event has its own container (Node HTTP, FaaS) the two are the same thing. A browser application builds one container for the whole visit and handles one event per navigation, through the same kernel, so `register()` ran once and `boot()` ran on every click: a measured run of four navigations gave `register` 1, `boot` 4.

  Besides the provider an application writes, the core provider is booted too: it attaches the application's `stone.listeners` to the event emitter in `boot()`. A browser application therefore added one more subscription for each of its listeners at every navigation, and after three navigations a single `emit` ran each listener three times.

  The kernel now boots a provider once per kernel, which is once per container. A provider whose `boot()` throws is booted again on the next event, until it succeeds. An event that arrives while a provider is still booting waits for that same `boot()` instead of starting another. The documentation of `boot` on `IServiceProvider` now says so.

  Behaviour change, for a browser (or React Native) application only: `boot()` is no longer called on every navigation. An application that counted on a `boot()` per navigation should use the `onHandlingEvent` hook, and one that wants something once per start should use `onStart`. Nothing changes on Node HTTP, on the FaaS adapters or in tests that build one container per event: each event has its own container, so each event boots its providers, as before (measured on the Node HTTP, AWS Lambda HTTP and AWS Lambda adapters, 4 events each: `boot` 4, `register` 4, before and after).

  The new tests use a real kernel and container: one provider booted once across several events, in the class and factory forms, a failed `boot()` retried and then booted once, a second event waiting for a `boot()` in flight, one container per event still booting each time, and the real core provider attaching a listener once.

- f49e091: fix(core): onTerminate runs for an event whose response failed to build

  An application learns that an event started on `onHandlingEvent` (a progress bar opens a counter on it) and that it is over on `onTerminate` (the bar closes it). The adapter ran `onTerminate` after the response had been built, outside any `finally` (`Adapter.buildRawResponse`). A response that failed to build, a view that throws while it renders in the browser or an `onBuildingRawResponse` hook that fails, left the event open: `onHandlingEvent` had fired and `onTerminate` never did, so the counter of that application never came back down.

  `onTerminate` now runs whether or not the response could be built, and the failure that interrupted the build still reaches the caller (if `onTerminate` itself throws, its error is the one raised, as it already was after a successful build). The FaaS and WebSocket adapters answer a failed response by building a second one with the same handler, so that `onTerminate` also runs on their error path. The handler is told once per event: that second build does not run `onTerminate` again. An event that ends normally, and an event whose handler threw and was answered by an error handler, run `onTerminate` once, as before.

  What changes for an application: a hook registered on `onTerminate` (or a handler method `onTerminate`) can now run for an event whose response failed to render. A hook that assumed a rendered response on `onTerminate` should not rely on it. `onTerminate` without `onHandlingEvent` stays what it was: the event that failed before the handler was entered is terminated too, so that logs are flushed and connections closed.

  The new tests drive a real kernel and a real adapter: a response that throws while rendering, a hook that fails before the raw response is built, a normal event, a handler that throws, and the FaaS pattern that builds a second response (one `onTerminate`, not two).

- fd3d5c0: fix(types): accept the options the documentation and the runtime already accept

  Behaviour does not change. Four types refused something the runtime has always accepted, so an application written the way the documentation shows failed to compile under `tsc` while working when run. Each is widened on the input side, the side an application writes. Nothing an application reads changes shape, and code that compiles today compiles unchanged.

  - **`defineConfig((blueprint) => blueprint.set(...))`** was rejected with TS2345 (`Type 'IBlueprint' is not assignable to type 'Promiseable<void>'`). The callback is called for its effect and what it returns is ignored, and `blueprint.set(...)` returns the blueprint, so the expression body is the shortest way to write it. `FunctionalConfiguration` now returns `Promiseable<unknown>`, which also covers `configure` and `afterConfigure` on a configuration class.
  - **`logger.level: 'info'`** was rejected with TS2322, because the level was typed by the `LogLevel` enumeration only, while the runtime reads the string and `defineLogger`'s own documentation writes `level: 'debug'`. `LoggerConfig.level` and the `level` option of `defineLogger` now take the enumeration or its string values (`'info' | 'warn' | 'error' | 'debug' | 'trace'`). The enumeration is unchanged and a string that is not a level is still refused.
  - **`defineStoneApp(options, [defineMiddleware(...)])`** was rejected, because the blueprints to merge were typed as full blueprints while `defineMiddleware`, `defineErrorHandler` and their siblings return partial ones. The parameter now takes partial blueprints, of which a full blueprint is a special case.
  - **`builder.watcher.debounce`** (`@stone-js/cli`) and **`useReact.viewTransitions`** and **`useReact.scrollRestoration`** (`@stone-js/use-react`) are read at run time and were missing from `BuilderConfig` and `UseReactConfig`. They are now typed, as a number of milliseconds (default `120`) and two booleans (default `true`). The two React options are declared by `@stone-js/use-react`, the renderer that reads them, as an addition to the `UseReactConfig` interface of `@stone-js/use-react-core`.

  The new tests compile small applications against the built declarations of each package, under `strict` and `exactOptionalPropertyTypes`, which is how a consumer sees them. Each of them fails under `tsc` on the previous sources, and each package now runs them with `test:types`, the way `@stone-js/authz` and `@stone-js/queue` do.

- Updated dependencies [a15b7e7]
- Updated dependencies [f9fd932]
- Updated dependencies [2d1e521]
- Updated dependencies [57a2979]
- Updated dependencies [0bd2ce5]
- Updated dependencies [a522a97]
- Updated dependencies [a5c116e]
  - @stone-js/config@0.8.21
  - @stone-js/service-container@0.8.21
  - @stone-js/pipeline@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/pipeline@0.8.20
- @stone-js/config@0.8.20
- @stone-js/service-container@0.8.20

## 0.8.19

### Patch Changes

- 6b76c36: chore: the API report refuses to run on a stale build

  `scripts/api-report.mjs` reads `dist`, so regenerating the baseline from a build that no longer matches its sources writes a **false** surface: after a branch switch, a rebase or a merge, it silently removes names the committed baseline correctly had, or carries another branch's additions into this one.

  That happened three times in a single day, each caught only because `api:check` failed afterwards. The write path now compares the newest modification time under each `src` with its `dist` and stops, naming the packages and saying what to do. The check path is untouched: a stale `dist` there produces a diff, which is already the right answer, and CI builds before checking anyway.

  No published package changes; the patch is on `@stone-js/core` only so the repository has a release note for it.

- cb52a51: fix(core): the legacy-decorator error names the way out

  Running `vitest` directly on a Stone.js application fails on the first decorated class:

  ```
  SetupError: Class decorators must be used with the 2023-11 decorators proposal.
  This usage is not supported.
  ```

  That message names neither the cause nor either fix, and it is the one a developer actually meets. The framework already had a good message explaining exactly this, on the neighbouring branch, for a case that fires far less often.

  The three terse messages now carry the same guidance, written once so the four cannot drift: the cause is a transformer emitting legacy decorators, `experimentalDecorators: true` makes esbuild (so Vite and Vitest) emit that form, and there are two ways out. `stone test` sets the right semantics for you, and a project keeping its own runner config sets them itself with `esbuild.tsconfigRaw.compilerOptions`.

  Measured on a scaffolded application: the same decorated class fails under a bare `vitest run` and passes under `stone test`, and passes under a plain runner config carrying those two options.

  The legacy shape of the published decorator signatures is deliberate, and stays. Measured on TypeScript 5.9: a factory typed legacy compiles only with `experimentalDecorators: true`, one typed 2023-11 only with it off, and a union of the two under neither. It is strictly either/or, so the checker is satisfied with the legacy shape while the runtime is 2023-11 throughout. What was missing was an error message that says which knob to turn.

- Updated dependencies [859d6ed]
  - @stone-js/pipeline@0.8.19
  - @stone-js/config@0.8.19
  - @stone-js/service-container@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/pipeline@0.8.18
- @stone-js/config@0.8.18
- @stone-js/service-container@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

  - @stone-js/pipeline@0.8.17
  - @stone-js/config@0.8.17
  - @stone-js/service-container@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/pipeline@0.8.16
- @stone-js/config@0.8.16
- @stone-js/service-container@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/pipeline@0.8.15
- @stone-js/config@0.8.15
- @stone-js/service-container@0.8.15

## 0.8.14

### Patch Changes

- ed1bdb8: fix: an extension point can say which event it reads, and telemetry answers the probe

  **SJ-44, and its family.** `IPolicy.authorize` was a function-typed property with no type parameter, so narrowing it in an implementation was rejected (`TS2416`) and an application had to drop its `implements` clause. Swept every interface an application implements: `IPolicy` and `IAuthorizer` were exposed, `ICommandHandler.match` ignored the event type its own interface already carried, and the page interfaces were safe (their contexts are `any`). All now carry the type they read:

  ```ts
  class PostPolicy implements IPolicy<IncomingHttpEvent> {
    authorize(event: IncomingHttpEvent): boolean {
      return event.getUser<Actor>() !== undefined;
    }
  }
  ```

  A type-level check runs with the authz tests, and removing the parameter now fails the package build.

  **SJ-30.** The API explorer printed the path the spec route was _declared_ with, so behind a router prefix the page asked for `/openapi.json` and got a 404, while writing the prefix into `specPath` made the router apply its own on top (`/v1/v1/openapi.json`). The explorer asks the router for the URL of the named route now. `swaggerUi.specUrl` states it outright for a document hosted elsewhere.

  **A health probe, in `@stone-js/telemetry`.** Telemetry is what you read after the fact; a probe is the question asked in the moment by something that cannot read. Enabling telemetry publishes `/health`: `200` to route traffic here, `503` to stop, and a body naming which dependency said no. Checks are declared like anything else, and resolved through the container so a check can hold the client it is checking:

  ```ts
  @HealthCheck("database")
  export class DatabaseCheck {
    constructor({ db }) {
      this.db = db;
    }
    async check() {
      return await this.db.ping();
    }
  }
  ```

  It never hangs (a check that misses its timeout is a failed check) and never stops at the first failure. `stone.telemetry.health.path` moves it, `false` serves nothing.

  **And the gap the probe found:** a module that stays platform-neutral and returns `OutgoingResponse` had its response handed to the adapter raw, which failed where the adapter writes, with an error about a chunk that names nothing. The kernel translates the agnostic response through the platform's resolver now; a platform subclass still passes through untouched.

  Plus: the i18n boot warning names the cause that actually bites, a configuration replacing the whole `stone.i18n` bucket and dropping what the build injected, and the rule is documented for every plugin-fed bucket.

- a67a77b: fix: an event's identity is one notion, computed one way

  `fingerprint()` is how anything that has to survive one event being handled twice finds its way back:
  a renderer stores its loader results under that key on the server and reads them under the same key
  in the browser. It was implemented twice, in two packages, and the two drifted.

  **A server-rendered page with a query string never found its own data.** An HTTP event keyed on the
  pathname alone, a browser event on the pathname _and_ the query, so a render of `/tasks?page=2` stored
  its data under `GET|/tasks` while the hydrating browser looked for `GET|/tasks?page=2`. Nothing
  failed and nothing was logged: the page simply refetched on every URL that carried a query. Measured
  on the SSR lab application, which wrote `GET|/` for `/?name=Ada`, and now writes `GET|/?name=Ada`.

  **And a non-latin URL threw.** The HTTP event used bare `btoa`, which only accepts latin1, so
  `/東京` failed with `InvalidCharacterError` from inside a render. The two implementations also
  disagreed on latin1 accents, `btoa` encoding `é` as one byte and the browser's UTF-8 path as two, so
  `/café` produced two different keys for the same page.

  `urlFingerprint` now lives in `@stone-js/core` and both events use it. The query is part of the
  identity, because `/tasks?page=2` and `/tasks?page=3` are two pages with two sets of data; the origin
  is not, because the same route served from two hosts is the same route. `IncomingHttpEvent`'s `full`
  form still narrows further with the user agent and the IP.

  **`IncomingEvent` gains a `fingerprint()` of its own**, so an event that carries a payload rather than
  a URL has an identity too: its type and a stable serialization of its metadata, with keys sorted at
  every depth and the timestamp excluded, because a server render and a browser render of the same
  event happen at different moments and must agree. Before this, dispatching such an event into a
  renderer failed with `event.fingerprint is not a function`, thrown from the kernel's error handler,
  which named nothing a reader could act on.

  The tests for both events were restating their implementation with `btoa`, which is why the drift
  survived: each one proved that the formula equalled itself. They now assert the properties that
  matter, and are pinned to the shared formula, so the two cannot disagree again without a failure.

  - @stone-js/pipeline@0.8.14
  - @stone-js/config@0.8.14
  - @stone-js/service-container@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/pipeline@0.8.13
- @stone-js/config@0.8.13
- @stone-js/service-container@0.8.13

## 0.8.12

### Patch Changes

- c971168: fix: authentication reads the header, and a contract describes the API

  Six defects reported from a pilot application, each reproduced before it was touched.

  - `@stone-js/auth` read the bearer token with `event.get('Authorization')`, and that accessor deliberately refuses to read headers, because it also reads the query string and the body. So the real header was ignored, every request stayed anonymous, and `?Authorization=` would have been read in its place. It reads `getHeader` now.
  - `@stone-js/openapi` documented every endpoint under `/`: a route's `path` is the pathname of the event it is answering, and no event is bound while generating a document. It reads the declared template, translates `:id` into `{id}`, declares the parameters the template requires, and publishes both paths for an optional segment.
  - A Zod 4 schema converted to `{}`, an empty JSON Schema meaning "anything", so every documented body and response was silently unconstrained. A schema that can describe itself is now asked to.
  - An explicit `contract:` block replaced everything derived, so documenting one `404` deleted the derived success response. It merges instead, per status, and a declared success status replaces the derived one rather than joining it.
  - The derived success status was always `200`, even for a handler answering `201`. The response decorators now record the status they build, so the document cannot contradict the code it came from.
  - `@stone-js/resources`: every `@ApiResource` the container resolved crashed on `checker`, an optional dependency read straight off the container, which resolves any name it is asked for and throws when nothing is bound.
  - `@stone-js/core`: `@Middleware` could only ever declare kernel middleware, so a middleware that reads the matched route could be registered from a blueprint but not from the decorator. `layer: 'app' | 'kernel' | 'router'` closes that, `global` keeps working.

  Packaging: `@stone-js/i18n`, `@stone-js/mcp-dev`, `@stone-js/openapi` and `@stone-js/use-react-native` published types referencing `@stone-js/cli` while declaring it as a dev dependency only. It is an optional peer now, so an application is never asked to resolve a package nobody told it about.

  - @stone-js/pipeline@0.8.12
  - @stone-js/config@0.8.12
  - @stone-js/service-container@0.8.12

## 0.8.11

### Patch Changes

- 13cebd1: fix: authentication reads the header, and a contract describes the API

  Six defects reported from a pilot application, each reproduced before it was touched.

  - `@stone-js/auth` read the bearer token with `event.get('Authorization')`, and that accessor deliberately refuses to read headers, because it also reads the query string and the body. So the real header was ignored, every request stayed anonymous, and `?Authorization=` would have been read in its place. It reads `getHeader` now.
  - `@stone-js/openapi` documented every endpoint under `/`: a route's `path` is the pathname of the event it is answering, and no event is bound while generating a document. It reads the declared template, translates `:id` into `{id}`, declares the parameters the template requires, and publishes both paths for an optional segment.
  - A Zod 4 schema converted to `{}`, an empty JSON Schema meaning "anything", so every documented body and response was silently unconstrained. A schema that can describe itself is now asked to.
  - An explicit `contract:` block replaced everything derived, so documenting one `404` deleted the derived success response. It merges instead, per status, and a declared success status replaces the derived one rather than joining it.
  - The derived success status was always `200`, even for a handler answering `201`. The response decorators now record the status they build, so the document cannot contradict the code it came from.
  - `@stone-js/resources`: every `@ApiResource` the container resolved crashed on `checker`, an optional dependency read straight off the container, which resolves any name it is asked for and throws when nothing is bound.
  - `@stone-js/core`: `@Middleware` could only ever declare kernel middleware, so a middleware that reads the matched route could be registered from a blueprint but not from the decorator. `layer: 'app' | 'kernel' | 'router'` closes that, `global` keeps working.

  Packaging: `@stone-js/i18n`, `@stone-js/mcp-dev`, `@stone-js/openapi` and `@stone-js/use-react-native` published types referencing `@stone-js/cli` while declaring it as a dev dependency only. It is an optional peer now, so an application is never asked to resolve a package nobody told it about.

  - @stone-js/pipeline@0.8.11
  - @stone-js/config@0.8.11
  - @stone-js/service-container@0.8.11

## 0.8.10

### Patch Changes

- 9f074f8: feat: `@stone-js/react-native-adapter`, so a domain runs on a phone

  The Integration dimension for a native mobile application. It captures what a phone can ask
  of an application (the URL it was launched with, deep links delivered while it runs,
  navigation from inside the app), turns each one into an `IncomingEvent`, and runs the render
  effect the view layer deferred. The domain is untouched: a handler answering `/tasks/:id`
  behind an HTTP adapter answers the same route when a notification opens `myapp://tasks/42`,
  and nothing in it knows the difference.

  It is the native counterpart of `BrowserAdapter`, with a `NavigationSource` where the browser
  has `window`, and it produces the same `IncomingBrowserEvent`, so pages and middleware move
  between web and native untouched.

  **Navigation closes a loop rather than hardcoding one.** The browser pushes a History entry
  and dispatches an event, which the adapter hears and answers. A phone has no History API, so
  the adapter owns a source that plays both parts: it wires `stone.router.navigator` during the
  build phase to push into the very source it listens to. `router.navigate('/tasks')` from a
  screen therefore re-enters the kernel exactly like a deep link, and pages calling `navigate`
  need no native-specific code. Both halves are the same object, which is why that wiring
  happens once, before any event, and not at runtime.

  **Deep links are the platform's, but the module is not imported.** `Linking` is resolved
  through a `LinkingResolver` that imports `react-native` lazily and returns nothing when it is
  absent. That is what makes the whole chain, adapter and kernel included, run under a plain
  Node test runner, and why a server-side suite that pulls this package in transitively still
  works.

  `react-native` is deliberately **not** a peer dependency either. Nothing here imports it
  statically, and any application that could satisfy such a peer is a React Native application,
  where it is already a direct dependency: the declaration would inform nobody, while pulling
  the entire Metro toolchain into the install of every workspace that merely builds against this
  package. Metro still needs a literal specifier to bundle the real module on a device, so the
  lookup keeps one and a local ambient declaration keeps the compiler satisfied when the package
  is absent, which in this repository is always.

  Enabled the two usual ways: `@ReactNative()` or `reactNativeAdapterBlueprint` on the
  manifest. Zero configuration by default: in-app paths resolve against `stone://app` (settable
  under `stone.reactNative.baseUrl`, so links and in-app navigation share an origin), and
  cookies are kept in memory since there is no document.

  **`AdapterConfig.variant` is no longer a closed union.** It was `'server' | 'browser' |
'console'`, so a platform outside that list could not name its own category without a core
  release: platform vocabulary held in the platform-agnostic core, which is the thing the
  architecture forbids. It is now `AdapterVariant`, which keeps the known values for completion
  (and adds `'native'`) while accepting any string. Nothing in the framework branches on it,
  which is what makes widening it safe; `platform` remains the value to match on.

  - @stone-js/pipeline@0.8.10
  - @stone-js/config@0.8.10
  - @stone-js/service-container@0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- 8b2bd5d: fix: CORS gets its two activation paths, and stops discarding the response it was meant to decorate

  `@Cors()` and `corsBlueprint` are the new, and only, ways to enable CORS. Both install it on the two dimensions it actually needs, because a cross-origin failure can happen on either side of the kernel:

  - **Kernel** (`HandleCorsMiddleware`): the normal path. Every response the kernel produces leaves with its CORS headers, and a preflight is answered outright with `preflightStop`.
  - **Adapter** (`EnsureCorsHeadersHook`, on `onBuildingRawResponse`): the last resort. When a request dies before or around the kernel, no kernel middleware ever ran, and a response without `Access-Control-Allow-Origin` is not a status the browser can read: it is an opaque network error. This is the same reason the framework carries an error handler at both levels.

  ```ts
  @Cors({ origin: ["https://app.example.com"] })
  @StoneApp({ name: "my-app" })
  export class Application {}

  // or, imperatively
  export const Application = defineStoneApp(handler, { name: "my-app" }, [
    corsBlueprint,
  ]);
  ```

  Nothing is allowed until you name an origin: with none configured, no `Access-Control-Allow-Origin` header is emitted at all, so enabling CORS never opens an application by itself.

  **`EnsureCorsHeadersHook` was replacing successful responses.** It handed its CORS middleware a `next` that unconditionally built a fresh `OutgoingHttpResponse.create({ statusCode: 500 })`, so `context.outgoingResponse` became an empty 500 (`content: undefined`, `prepared: false`) on **every** request, including the ones that succeeded. The wire response survived only by luck: every adapter's `ServerResponseMiddleware` copies the real response into the raw builder before this hook runs, and the hook's `addIf` will not overwrite a status that is already there. Anything reading `context.outgoingResponse` afterwards, a later hook, `onTerminate`, or an adapter that builds its response at that point, saw the empty 500 instead of the answer. It now decorates the response that exists and synthesizes one only when there is none, which is the case it was written for.

  **Both starters activate CORS again**, through the decorator and the blueprint respectively. They previously reached it through `defineBlueprintMiddleware(CORSHeadersMiddleware)`; `CORSHeadersMiddleware` is deprecated in favour of the two paths above, and is now the only thing that helper was used for in first-party code.

  **`BlueprintBuilder` asserts the pipeline still produced a blueprint** and otherwise throws a `SetupError` naming the broken contract. A build-phase middleware runs once, before any event, and must return `await next(context)`; registering a per-event middleware as one is the usual way to break that, since both shapes are `handle(context, next)` and neither the types nor the runtime object to it. The assertion is a private method on the builder it protects.

- 6584764: feat(core): order configurations with `priority`

  A real application has several configurations (static settings, a remote overlay, one per vendable module) and some depend on values another one loads. Nothing ordered them, so two configurations writing the same key had an undefined winner, and a configuration reading a remotely-loaded value could not guarantee it ran after the loader. Consumers merged unrelated concerns into one class to force the order by hand.

  `@Configuration({ priority })` and `defineConfig(fn, { priority })` now order them, ascending, with named steps: `ConfigurationPriority.Sources` (0), `.App` (10, the default) and `.Module` (20). Equal priorities keep their declaration order, so a configuration that declares nothing behaves exactly as before.

  Configurations also run **after** the module scan rather than interleaved with it, which is what makes explicit configuration reliably win over the implicit configuration of decorators, whatever order modules were discovered in.

- caf14e3: fix(core): decorator SetupErrors name their likely cause

  `SetupError: This decorator can only be applied to class methods` gave no lead, and the toolchain rule behind it was written nowhere. The three decorator guards now state it: Stone.js needs TC39 2023-11 decorators, the usual cause is a transformer emitting the legacy form, `experimentalDecorators` makes esbuild (so Vite and Vitest) do exactly that, and every transformer in the project must emit 2023-11. Each message links the troubleshooting page.

  The Troubleshooting page was also **wrong** on this, and is corrected: it told readers not to enable `experimentalDecorators`, which is impossible today. Verified with `tsc`: without the flag a method decorator fails to typecheck (`TS1241`, `TS1270`), because the published signatures are legacy-shaped while the bodies require a 2023-11 context. The page now explains why the flag is a compiler appeasement, ships the Vitest + Babel config that lets a real application boot in tests, records that esbuild 0.25 implements 2023-11 correctly on its own (so the flag is what forces Babel back in), and documents the symbol-key pitfall where `JSON.stringify(Class[Symbol.metadata])` prints `{}` even when everything is correct.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- e507985: fix(core): the error-handler contract accepts what the kernel consumes

  `IErrorHandler.handle` required a fully built response type, while the intended usage (and the framework's own `RouterErrorHandler`) returns plain response options that the kernel hands to its `responseResolver`. The framework cast itself and every consumer had to reproduce that cast.

  `FunctionalErrorHandler` now returns `UResponse | ResponseResolverOptions`, a pure widening, so existing handlers keep compiling. `RouterErrorHandler` drops its internal cast accordingly.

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

- Updated dependencies [0629318]
- Updated dependencies [f6d9fe4]
  - @stone-js/config@0.8.9
  - @stone-js/pipeline@0.8.9
  - @stone-js/service-container@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/pipeline@0.8.8
- @stone-js/config@0.8.8
- @stone-js/service-container@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/pipeline@0.8.7
- @stone-js/config@0.8.7
- @stone-js/service-container@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/pipeline@0.8.6
- @stone-js/config@0.8.6
- @stone-js/service-container@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/pipeline@0.8.5
- @stone-js/config@0.8.5
- @stone-js/service-container@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/pipeline@0.8.4
- @stone-js/config@0.8.4
- @stone-js/service-container@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/pipeline@0.8.3
- @stone-js/config@0.8.3
- @stone-js/service-container@0.8.3

## 0.8.2

### Patch Changes

- d7f213c: Code-quality pass (SonarCloud) with one security fix.

  - Fix a broken JSONP callback sanitizer in `@stone-js/http-core`: a malformed character class
    (`[^\\[\\]\w$.]`) closed early, so the "sanitized" callback was left almost untouched and could
    carry `<`/`>`. It now strips characters outside `[\w$.[\]]`, closing a reflected-XSS vector.
  - Harden the website deploy workflow: GitHub Pages permissions moved from workflow level to the
    jobs that need them (least privilege).
  - Assorted maintainability cleanups: `RegExp.exec` over `String.match`, `Set` membership,
    `export…from` re-exports, extracted nested templates/ternaries, `.some()` over
    `filter().length`, default parameters, and more.

  No public runtime behavior change (other than the JSONP sanitizer now behaving as intended).

  - @stone-js/pipeline@0.8.2
  - @stone-js/config@0.8.2
  - @stone-js/service-container@0.8.2

## 0.8.1

### Patch Changes

- Maintenance release: monorepo hygiene and code-quality cleanup (no runtime behavior change).

  - Remove obsolete per-module `.github` directories and stale `package-lock.json` files; the
    monorepo builds from a single root pnpm workspace and root CI, which clears the Dependabot
    alert noise those legacy trees produced.
  - SonarCloud pass across the workspace: `node:` import protocol, `String.raw`/`codePointAt`
    modernizations, redundant union-type cleanups, unique test titles, extracted nested ternaries,
    and optional catch bindings.
  - Fix a quadratic (super-linear) slash-trim regex in the cloud-file S3/GCS/Azure drivers.
  - Replace MD5 with SHA-256 in the cache hash helpers.

  `replaceAll`/`Object.hasOwn` are intentionally avoided so the published packages stay ES2015-safe
  for the browser (preset-env runs without polyfills).

  - @stone-js/pipeline@0.8.1
  - @stone-js/config@0.8.1
  - @stone-js/service-container@0.8.1

All notable changes to the "Stone.js Core" extension will be documented in this file.

## Unreleased

## [0.2.1](https://github.com/stone-foundation/stone-js-core/compare/v0.2.0...v0.2.1) (2026-06-13)

### Bug Fixes

- updated Container dependencies to fix bugs ([#41](https://github.com/stone-foundation/stone-js-core/issues/41)) ([59a6e39](https://github.com/stone-foundation/stone-js-core/commit/59a6e394d7d4b96f8b1b296ebeba890c8813095e))

## [0.2.0](https://github.com/stone-foundation/stone-js-core/compare/v0.1.4...v0.2.0) (2026-04-05)

### Features

- Add onEvent hook to kernel for incoming event injection ([#38](https://github.com/stone-foundation/stone-js-core/issues/38)) ([0e50ee4](https://github.com/stone-foundation/stone-js-core/commit/0e50ee4552f6844287b38c6def62ad947ec7d204))

## [0.1.4](https://github.com/stone-foundation/stone-js-core/compare/v0.1.3...v0.1.4) (2026-03-29)

### Bug Fixes

- export IContainer directly ([#37](https://github.com/stone-foundation/stone-js-core/issues/37)) ([a1d2a92](https://github.com/stone-foundation/stone-js-core/commit/a1d2a92a59de5d2cce271cd03225f3341b4d3791))
- register event listener in boot stage instead of register stage ([#35](https://github.com/stone-foundation/stone-js-core/issues/35)) ([aa09e56](https://github.com/stone-foundation/stone-js-core/commit/aa09e568169f8c4e31af0a53be6a253620847aa0))

## [0.1.3](https://github.com/stone-foundation/stone-js-core/compare/v0.1.2...v0.1.3) (2025-07-19)

### Bug Fixes

- update deps and fix response guard in kernel ([#22](https://github.com/stone-foundation/stone-js-core/issues/22)) ([5cb2081](https://github.com/stone-foundation/stone-js-core/commit/5cb2081d4a0ee3eada4ac54584bb433293690913))

## [0.1.2](https://github.com/stone-foundation/stone-js-core/compare/v0.1.1...v0.1.2) (2025-07-01)

### Bug Fixes

- bind non-global middleware to the container ([#19](https://github.com/stone-foundation/stone-js-core/issues/19)) ([9942811](https://github.com/stone-foundation/stone-js-core/commit/99428119fe074bafa7fff19c351cf03515fadecf))

## [0.1.1](https://github.com/stone-foundation/stone-js-core/compare/v0.1.0...v0.1.1) (2025-06-12)

### Miscellaneous Chores

- migrate to stone-foundation, integrate sonar cloud and add security policy ([#14](https://github.com/stone-foundation/stone-js-core/issues/14)) ([fa3aa5e](https://github.com/stone-foundation/stone-js-core/commit/fa3aa5e08f8ebda739bd4fb0a7ba61d502b68790))

## [0.1.0](https://github.com/stone-foundation/stone-js-core/compare/v0.0.4...v0.1.0) (2025-06-04)

### Features

- major internal restructuring and cleanup ([#10](https://github.com/stone-foundation/stone-js-core/issues/10)) ([eb49057](https://github.com/stone-foundation/stone-js-core/commit/eb4905700b68d877c83920dea41d27fb1c7f6b98))
- This Version introduces a comprehensive internal refactoring of the Stone.js core module to improve maintainability, developer experience, and project readiness for future releases.

#### Highlights

- **Documentation Overhaul**

  - Updated `StoneFactory`, `Kernel`, and related modules to match the latest internal API.
  - Removed outdated references and improved clarity for new contributors.

- **License and Legal**

  - Switched project license from **Apache 2.0** to **MIT**.
  - Updated `README.md` to reflect the new licensing and project scope.

- **CI & DevOps Improvements**

  - Integrated **Codecov** for test coverage reporting.
  - Added **Dependabot** configuration for automated dependency updates.

- **Blueprint Utilities**

  - Introduced new utility functions to streamline blueprint definition and validation.

- **Testing Enhancements**

  - Achieved 100% unit test coverage on core adapters and blueprint modules.
  - Improved test organization and consistency across the project.

- **Imperative API Polishing**

  - Refined the imperative API for better developer ergonomics and internal coherence.

This restructuring lays the groundwork for the upcoming beta phase and prepares the core for long-term stability.

## [0.0.4](https://github.com/stone-foundation/stone-js-core/compare/v0.0.36...v0.0.4) (2025-01-21)

### Features

- implement response resolver for kernel ([7b609ec](https://github.com/stone-foundation/stone-js-core/commit/7b609ec8ba784ecdcf8353e8626cb5efb0b144ab))

## [0.0.36](https://github.com/stone-foundation/stone-js-core/compare/v0.0.35...v0.0.36) (2025-01-06)

### Features

- improve lifecycle hooks, implement error handler mechanism and legacy decorator compatibility ([8375902](https://github.com/stone-foundation/stone-js-core/commit/83759020101bdf94fc7c7a0d8609e63689d57c0f))

### Bug Fixes

- fix typing issues and update dependencies ([d28941a](https://github.com/stone-foundation/stone-js-core/commit/d28941aea6c8a2d26eb8cc9621f78faa8122d968))

## [0.0.35](https://github.com/stone-foundation/stone-js-core/compare/v0.0.34...v0.0.35) (2024-12-07)

### Miscellaneous Chores

- fix issues in errorHandler and allow onTerminate hook to finish gracefully ([bd81faa](https://github.com/stone-foundation/stone-js-core/commit/bd81faa568439cf30eb0c939171bd081c0b50861))

## [0.0.34](https://github.com/stone-foundation/stone-js-core/compare/v0.0.33...v0.0.34) (2024-12-05)

### Miscellaneous Chores

- move ErrorHandler config from global config to adapter config ([775bef5](https://github.com/stone-foundation/stone-js-core/commit/775bef589e4302e7bceb11d58608ca782f3078c7))

## [0.0.33](https://github.com/stone-foundation/stone-js-core/compare/v0.0.32...v0.0.33) (2024-12-01)

### Miscellaneous Chores

- rename AdapterBuilder to AdapterEventBuilder ([59c27bd](https://github.com/stone-foundation/stone-js-core/commit/59c27bdae04e7adc72d7c3e25cee704d5e04ce0c))

## [0.0.32](https://github.com/stone-foundation/stone-js-core/compare/v0.0.31...v0.0.32) (2024-11-28)

### Miscellaneous Chores

- change the way Adapter and Kernel handle and process incoming event ([c4dbb69](https://github.com/stone-foundation/stone-js-core/commit/c4dbb69a8c86aa6134b62f7d9cac7dabb444c749))
- make OutgoingResponse properties mutable ([9cce3ac](https://github.com/stone-foundation/stone-js-core/commit/9cce3accbbae4e07f941cf224818cba52006a712))

## [0.0.31](https://github.com/stone-foundation/stone-js-core/compare/v0.0.3...v0.0.31) (2024-11-25)

### Miscellaneous Chores

- throw SetupError for blueprint utilities ([a1d0e9f](https://github.com/stone-foundation/stone-js-core/commit/a1d0e9f001d3ced56e24beb77bf778d53bbcde5a))

## [0.0.3](https://github.com/stone-foundation/stone-js-core/compare/v0.0.2...v0.0.3) (2024-11-25)

### Miscellaneous Chores

- add custom errors ([dd7eaec](https://github.com/stone-foundation/stone-js-core/commit/dd7eaec566465ef84c36b87b824f8ea9ab76e8fa))

## 0.0.2 (2024-11-23)

### Features

- implement core ([be89f75](https://github.com/stone-foundation/stone-js-core/commit/be89f756f02a94c320588453a86b3e95bc4e060f))

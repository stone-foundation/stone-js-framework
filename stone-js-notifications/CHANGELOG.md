# @stone-js/notifications

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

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

- 4c4b62f: refactor(notifications): `defineNotice` takes `isClass` and `isFactory` in its options, like every other `define*`

  `defineNotice(module, options, isClass)` was the only helper that took the form of the module as a third positional boolean. It now reads `isClass` and `isFactory` from the options, so a notice can be a class, a factory or a function, as everywhere else. The positional form still works and is marked `@deprecated`; it is removed in 1.0.0.

  A factory notice is called with the container, a function notice is used as it is. `NoticeDeclaration` gains `isFactory`, and the registry honours it.

  ### Breaking

  - Before: `defineNotice(WelcomeNotice, { name: 'welcome' }, true)`. After: `defineNotice(WelcomeNotice, { name: 'welcome', isClass: true })`. The old call keeps working for now, and the editor shows it as deprecated.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- ef1f443: fix(cache,queue,realtime,cloud-file,rate-limit,telemetry,notifications,i18n,event-bus): data and reliability defects of the 0.9 modules

  **cache.** The default key of `@Cacheable` and `@CacheEvict` was `<scope>:<8 hex digits>`, a 32-bit FNV-1a hash of the arguments, so two different calls collided after about 77 000 distinct arguments and one served the other's value (`['f2kb8x26772']` and `['qylqasx40356']` both gave `4fa115ba`). The key is now `<scope>:<first 32 hex digits of a SHA-256>` of a canonical text of the arguments (strings, `undefined`, `null`, `NaN`, `-0`, bigint, `Date`, `Map`, `Set`, typed arrays, class instances and cycles are all told apart; the digest is computed in plain JavaScript, so the browser bundle gains no `node:crypto`). The exported `hash()` is unchanged and documented as not collision-resistant. **Every default-keyed entry written by an earlier version is no longer found: the cache is cold once after upgrading.** `RedisCacheStore.clear()` with no `prefix` ran `SCAN *` and deleted the whole Redis database, sessions and queues included, and `@CacheEvict({ all: true })` did the same. The store now has a default prefix, `cache`, joined to the key with a colon like the queue and realtime stores (`cache:<key>`), and `clear()` only scans `cache:*` (or your prefix, glob characters escaped); an empty prefix means the default. **Entries an earlier version wrote to Redis without a prefix are no longer read, and `clear()` no longer removes them; delete them by hand if they matter.**

  **rate-limit.** The Redis limiter's default prefix is `ratelimit:` and a custom one was concatenated as written, so `prefix: 'app'` wrote `appKEY`. A prefix that does not end with `:` now gets one (`app:KEY`). The default and every prefix already ending in `:` give the same keys as before.

  **cache, queue, realtime, cloud-file.** `@Cache()`, `@Queue()`, `@Realtime()` and `@CloudFile()` with no argument threw a `TypeError` while the module loaded, although the blueprint form needs none. Every argument is now optional and no argument registers the module with its defaults (`memory`, `local` for cloud-file), exactly as the blueprint does. With an argument the behaviour is unchanged; `driver` is optional in the option types.

  **queue.** The worker loop did not catch a store error: one failed `reserve()` (a Redis restart, a network blip) rejected the loop and the worker was gone for good while the process kept running. It now logs the error through the container's `logger`, waits with a doubling backoff (the idle `sleep`, capped at 30 s) and tries again; the first good pass resets it, and `stop()` also ends a wait in progress.

  **telemetry.** An exporter whose `export()` returned a rejected promise raised an unhandled rejection, which ends a Node process by default, and one whose `flush()` threw made `flush()` reject. Neither happens now: telemetry never stops the process or an event over its own failure.

  **notifications.** `notify()` rejected when a recipient resolver or a template threw, and answered `queued: true` when `queue.dispatch()` threw, so the caller believed a lost notification was on its way. A throwing resolver is logged and that recipient is left out; a throwing template gives a non-retryable `failed` outcome for that channel; a refused dispatch gives `queued: false` and a retryable `failed` outcome per channel (`queued: true` only when something was queued). The documented `attempts` option was ignored by the queue, which only reads `maxAttempts`; it is now honoured.

  **i18n.** With no `locales` configured, any string a client sent (`?lang=xx_yy`, an `x-locale: !!!` header, a `locale` cookie) was accepted as a locale, and `Intl` then threw a `RangeError`, a 500 for every request carrying it. A candidate that is not a valid language tag is now left out like an unsupported one, the next source or the default locale is used, and one `info` line is logged.

  **event-bus.** `EventBusManager.setInstance()` kept the manager of the last event in a static field of the module, in breach of the rule that nothing survives an event. Nothing in the framework read it back. The field and the write are gone; `setInstance()` and `getInstance()` stay exported so no import breaks, are marked `@deprecated`, and throw an `EventBusError` saying to inject `eventBus` instead.

  **cloud-file.** A disk `root` is a confinement, but the S3, GCS and Azure drivers joined it to the path as text: `../other/secret.txt` became `tenants/acme/../other/secret.txt`, which anything that resolves the key after the store can turn into another tenant's object. A `..` segment or a NUL byte is now refused with a `CloudFileError` before the store is asked for anything. The `CloudFileDriverFactory` doc no longer claims that drivers can be added through `stone.filesystem`; that set is closed.

  No public name, configuration key or documented default changes, and the API reports are unchanged.

- 226a24b: fix(notifications): two notices for one event fail at startup instead of one silently winning

  A notice that names a domain event (`@Notice({ on })`) is subscribed to that key of the key router, which keeps one handler per key. Two different notices naming the same event therefore registered two handlers for one key, and the last one replaced the first. The application booted, the event arrived, and only the second notice was delivered. The first never ran, and nothing said so.

  This is a mistake in the configuration, and it is now refused when the application starts. The error is a `NotificationConfigurationError` that names the event and every notice that claims it, by name and by class, and says what to do instead:

  - Telling several people, or using several channels, is one notice. `recipients(event)` can answer several people, `notify(event, { recipient })` returns a body per channel, and the notice's `channels` lists them.
  - Otherwise each notice gets its own event.

  The same notice declared twice, for instance by its decorator and again with `defineNotice` in configuration, is one notice and is let through. The generic key routing of `@stone-js/router` is unchanged: there, the last handler registered for a key wins on purpose, which is how a key is overridden.

  An application that declared two notices for the same event, and did not notice that only one of them ran, now has to merge them or give them distinct events. The README and the `on` option document the rule.

  The new tests boot real applications with `createTestApp` (the kernel, the key router and this module) and drive them with events: two notices for one event refuse to start whichever way they were declared, two notices for two events and a notice declared twice start, and one notice reaches several people through several channels.

- 8326e5c: fix(notifications): a notice reaches its event, the delivery job runs, and the in-app channel finds realtime

  Three things this module declares were resolved by another module, and none of them could be built. Each one failed on the first event of a real application.

  - **`@Notice({ on })` never received its event.** The notice was subscribed with an anonymous factory pushed on `stone.keyRouting.handlers`, an array for classes carrying `@OnKey` methods. The key router builds each entry with `container.make(module)`, and nothing had bound the factory, so the first event failed with `Failed to resolve a binding with a key of [Function: module]`. The subscription is now a class per notice, declared as a service (alias `noticeSubscription:<name>`) and routed from `stone.keyRouting.definitions`, the shape the router resolves. It also works whichever of the key router and the notifications is registered first.
  - **The delivery job could not run.** With `@stone-js/queue` enabled, the first event failed with `Failed to resolve a binding with a key of [Function: DeliverNotification]`: the queue builds its handlers when its provider registers, and the class was never bound. Binding the class was not enough, because its constructor asks for `notifier`, which this module's provider bound after the queue's provider had already asked when the blueprints were listed in that order. The blueprint now declares the job (aliased by its job name) and the notifier (`notifier`) on `stone.services`, which are bound before any provider runs. The provider no longer binds the notifier itself.
  - **The `in-app` channel never found the broadcaster.** It looked for a service named `broadcaster`, and `@stone-js/realtime` binds its default broadcaster as `realtime`, so the channel answered `The in-app channel needs a realtime broadcaster` with realtime enabled. It now reads `realtime`.

  An application that uses `@Notice` with `on`, delivers notifications through `@stone-js/queue`, or uses the `in-app` channel should update. A notice that names an event still needs the key router enabled (`@KeyRouting()`, or `@BusListener()` from `@stone-js/event-bus`) for the event to reach it.

  The new tests boot real applications with `createTestApp` (the kernel, the key router, the queue, realtime and this module), publish an event, run a worker and read what a recorded channel and an open tab received. The existing tests of this package built their handlers by hand, which is why none of this was seen. The package now has `@stone-js/testing` as a development dependency.

- 916f792: docs: the examples in the READMEs and in the JSDoc inject services the way the container does

  A class the container builds receives the container, one object, and takes what it needs from it by name. The READMEs of cache, cloud-file, event-bus, queue, realtime, notifications, node-ws-adapter, aws-apigw-ws-adapter and use-react-native, and the JSDoc of `@JobHandler`, `@RealtimeGateway`, `@Policy`, `@HealthCheck`, `@ValidationSchema` and `@ApiResource`, wrote `constructor (private readonly cache) {}` instead. A parameter property binds the whole container to `this.cache`, so every method the example then called (`remember`, `put`, `emit`, `dispatch`, `to`, `notify`, `find`) was looked up in the container as a binding and failed with `Failed to resolve a binding with a key of type string with a value of 'remember' from the service container.` An assistant copies what a README shows, so the mistake was copied with it. The examples now read `constructor ({ cache }) { this.cache = cache }`, the form the starters, `@stone-js/i18n` and the documentation use.

  Each corrected example was run in a real application booted with `createTestApp` (the injected service answers; the old form throws the error above), including a gateway reached through the key router, a job handler fed by the worker, and a notice, a channel and a notifier built from their own dependencies.

  Four other examples did not work either, and are corrected:

  - **event-bus**: `emit(..., { targets: ['local', 'cloud'] })` threw `No event-bus connection registered under "cloud"`. A target is the name of a connection, and `@EventBus({ driver: 'eventbridge' })` names its connection after its driver, so the target is `'eventbridge'`.
  - **edge-adapter**: `serveCloudflare(Application)` booted an application with no handler and answered `500`. The helper takes its options: `serveCloudflare({ modules: [Application] })`.
  - **notifications**: the notice examples passed `{ lng: locale }` to `i18n.t`. The one-off locale option of the translator is `locale` (`lng` only worked by falling through to the translation engine).
  - **rate-limit**: `event.getUser()?.userId` does not compile on a typed event, because `getUser` is generic and defaults to `undefined`. The example now says `event.getUser<{ userId: string }>()`.

  The `@ApiResource` and `Resource` examples also pass what the container hands them to `super(dependencies)`. Calling `super()` with nothing left the resource with its own contract checker, whatever `contractChecker` the application had bound.

  No code changes.

- 5771a10: docs: the examples inject services the way the container builds a class, and say what a handler decorator needs

  The container builds a class by handing it itself, a proxy that resolves a service by the name it is asked for. The README examples of nine packages wrote `constructor (private readonly realtime) {}`, which keeps that proxy as `realtime`: the first call on it (`this.realtime.to(...)`, `this.queue.dispatch(...)`) threw a `ContainerError`. A class has to name what it needs by destructuring its first parameter, `constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }`, so the examples now do, in the READMEs and in the JSDoc of `@RealtimeGateway`, `@JobHandler`, `@ApiResource`, `@ValidationSchema`, `@Policy` and `@HealthCheck`. The `@stone-js/cache` example also defines the `compute` method it calls, and the `@stone-js/resources` example, which defined a resource from a function and threw `A resource schema must be runnable`, now defines it from a schema.

  `@Validate`, `@Returns`, `@Protect`, `@Can` and `@Throttle` were documented as working in a single-handler application, a CLI command or the browser, without a router. They do not: each is read by a middleware registered on the router's middleware, so an application without a router has nothing that reads it, a body that breaks the schema reaches the handler, a hidden field leaves, a caller who is not authenticated or allowed reaches the handler, and a throttled handler is never throttled. The JSDoc and the README now say so. Nothing changes in how the code behaves.

  Each README example is now read from disk by a behavior test of its package, compiled the way the build compiles it, and run on the real package.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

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

- Updated dependencies [998a38c]
  - @stone-js/i18n@0.8.20
  - @stone-js/queue@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/realtime@0.8.20

## 0.8.19

### Patch Changes

- 6f4f908: fix: `@NotificationChannel` and `@JobHandler` compile again

  Both decorators failed with `TS2693: only refers to a type, but is being used as a value` for **every** TypeScript consumer, while working perfectly in JavaScript. The documentation teaches both, with the exact code.

  The cause is one line of the build. Each package's public entry point is a barrel of `export *` lines, and in these two a decorator shared its name with a type declared in another file: `NotificationChannel` was also the channel port, `JobHandler` was also the handler shape. Two star exports offering one name make the export **ambiguous** (`TS2308`), so TypeScript keeps neither, the name leaves the public types, and the JavaScript bundle keeps exporting the function. Green tests, green build, an API nobody could call.

  It cannot be repaired from the barrel. Re-exporting both halves explicitly resolves the value and loses the type, and merging them needs both declarations in one file, which a barrel of re-exports is not. So the name is freed at the source, and the decorators keep the name the documentation teaches:

  - `@stone-js/notifications`: the channel port is now **`Channel`** (was `NotificationChannel`). `NotificationChannelFactory` is unchanged and returns `Channel`.
  - `@stone-js/queue`: the handler shape is now **`JobHandlerType`** (was `JobHandler`). `JobHandlerMeta` and `JobHandlerOptions` are unchanged.

  **This renames two exported types.** An application that annotated against them changes the import; one that used the decorators gains a compiler that accepts them. Nothing changes at runtime, in either direction.

  Two guards so the class cannot come back. The build now **fails** when two declarations reaching a public entry point share a name, naming both files, because a name that silently leaves the public types is exactly what shipped here; the dual browser/server builds are unaffected, since those trees are already kept off the barrel. And both packages gain a type-level test compiled against their built declarations, using the decorator the way the documentation writes it. Verified against the published 0.8.18 types: the new tests reproduce `TS2693` there, and pass on this build.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [6f4f908]
- Updated dependencies [a33d072]
  - @stone-js/core@0.8.19
  - @stone-js/queue@0.8.19
  - @stone-js/realtime@0.8.19
  - @stone-js/i18n@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/queue@0.8.18
- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/realtime@0.8.18
- @stone-js/i18n@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

- 31e3b2e: feat: one declaration reaches a person wherever they are

  `@stone-js/notifications` reaches someone by email, on an open tab, or through a channel you wrote, from one call:

  ```ts
  await notifier.notify(guardianId, "guardianship.consent_needed", { child });
  ```

  **Decide now, deliver later.** A request resolves who the person is, chooses the channels and dispatches a job; a worker performs the delivery, running the same code the inline path runs so a retry means exactly what the first attempt meant. Reaching a mail provider takes as long as it takes, and a request that waits for one times out on the endpoint the user is watching. Without a queue, delivery happens in the request, which is right for development and says so when it was not what you asked for.

  **A template key, never a rendered body.** What is not copied does not have to be erased, and a message queued before a translation was fixed goes out fixed. Keys are looked up in `@stone-js/i18n` under `<key>.subject` and `<key>.body`, in the **recipient's** locale, never the request's: a French-speaking guardian invited by an English-speaking member of staff reads French. A missing translation renders its key rather than an empty string, because an empty subject looks like a broken mail client and gets ignored for months.

  Three channels ship. `log` is the zero-config default: it writes the message where you write everything else, reaches nobody, and says so on first use, because a default that quietly sent real mail would send it from the first test run. `in-app` broadcasts on the recipient's own realtime channel, which is the half that makes this a module rather than a mail client wrapped in a service: one `notify()` reaches the mailbox and the tab, and the application wires neither to the other. `smtp` sends mail through `nodemailer`, over SMTP rather than a provider's API, so one channel reaches all of them without this package choosing a vendor for you.

  `sms` and `push` are deliberately not shipped: a channel that picked a vendor would be wrong for everyone who chose a different one. Register yours with `channels: [{ name, factory }]`, or as a class with `@NotificationChannel('sms')`, and it is a channel like any other.

  A channel **returns** an outcome rather than throwing, and the outcome says whether another attempt could work: a provider being down is retryable, an address that does not exist never will be, and retrying that forever is how a queue fills with work that cannot succeed. A channel that throws anyway is treated as retryable, since a throw is an adapter bug rather than a verdict; a setup mistake is reported as permanent so it is not retried into the ground.

  **What the module decides, and what it does not.** It decides who learns what, through which channel, and in which language. It never decides _whether_ to send: consent, preferences, quiet hours and audiences stay in the application, because the rules that matter there are about its own people. `notify()` also never throws at its caller, since a notification is almost always a side effect of something that already succeeded, and failing that operation because a provider was down would undo work that was correct.

  **A notice is a class, and the class is where the content lives.** `@Notice({ name, on, channels })` carries metadata only, with an imperative `defineNotice` that says the same thing. There is no `content` option, deliberately: text in a decorator is text that cannot be translated, formatted, or read off the event. The class answers `notify(event, { locale, recipient })` and returns a body **per channel**, because a text message is not an email; a channel it says nothing about falls back to the declared template rather than sending an empty body. It is built through the container, so it asks for i18n, a repository, a URL signer.

  **And with `on`, nobody calls the notifier.** A module emits what happened, and the notice that named that event decides who learns about it. The notice subscribes through the light key router, the same one `@stone-js/event-bus` routes domain events through, so the emitting module imports nothing and is never reopened when a channel is added. A coupling that does not exist cannot become a cycle. Reacting to an event makes `recipients(event)` required, because the event carries the account and only the notice knows which field that is: guessing would send to the wrong person.

  Three more things modern applications actually need. **Deduplication**, the most common production failure of any notification system: name an occurrence, through `dedupe` on the call or `dedupe(event)` on the notice, and the repeat is dropped. Keys are claimed atomically in `@stone-js/cache`, so the store is the one the application already chose; without it, deduplication does not happen and says so once. **Announcement**: each delivery emits `notification.delivered` or `notification.failed` on the bus, carrying the notice, the channel, the outcome and the recipient's id but never their address, so an application keeps the delivery ledger it wants without this module owning one. **A preview** that renders exactly what delivery would render, per channel, sending nothing, and a `delay` the queue defers, because a timer held in a process a cold start can end is not a reminder.

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/i18n@0.8.17
  - @stone-js/queue@0.8.17
  - @stone-js/realtime@0.8.17
  - @stone-js/config@0.8.17

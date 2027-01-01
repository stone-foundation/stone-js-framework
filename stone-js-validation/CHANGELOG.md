# @stone-js/validation

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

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

- 2cdd1f2: refactor(errors): every error a module raises carries a stable `code`, and the modules share one base

  Of the nineteen errors the modules raise, only four carried a `code`; the other fifteen left `error.code` undefined, so a script or a log query had to parse the message. Each now sets one, as a string that does not change when the message is reworded:

  `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`.

  `RateLimitError` (`RATE_LIMIT_EXCEEDED`), `McpError`, `McpConfigurationError` and `NotificationConfigurationError` already had one and keep it. A `code` passed by the caller in the options still wins.

  `ResourceContractError` and `TelemetryError` extended `RuntimeError` while every other module error extends `IntegrationError` (itself a `RuntimeError`). They now extend `IntegrationError` too, so `instanceof IntegrationError` catches all of them.

  The configuration error of `@stone-js/auth` was the only one not spelled `*ConfigurationError`.

  ### Breaking

  - Before: `AuthConfigError` from `@stone-js/auth`, whose `name` was `'AuthConfigError'`. After: `AuthConfigurationError`, whose `name` is `'AuthConfigurationError'`. An error handler registered under the old name must use the new one.
  - Before: `error.code` was `undefined` on fifteen module errors. After: each has a stable `code`: `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`. Code that tested `error.code === undefined` to recognise them must test `error.name` or the new code.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 3e4bfb2: fix(router): an application that declares what no enabled module enforces refuses to start

  Behaviour change (startup failure instead of a route that answers everyone).

  A route that declares `auth`, `authz`, `validation`, `rateLimit` or `resource`, or whose handler carries `@Protect`, `@Can`, `@Validate`, `@Throttle` or `@Returns`, is read by a route middleware that only exists once the module that owns it is enabled. In an application that had not enabled the module, the declaration was ignored without a word. The application started, and the route behaved as if it declared nothing: a route marked `auth: true` answered anonymous callers, a route with a `rateLimit` budget served every request, a route with a `resource` returned the whole model, and a route with a `validation` schema accepted any input. The explicit guards (`requireAuth`, `requireScopes`, `authorize`) were not affected: they fail closed.

  The router now carries a table of the options a module reads (`stone.router.guardedOptions`), and each module claims its own options from its blueprint (`stone.router.enforcedOptions`), whether it is enabled by its decorator or by its blueprint. A check at the end of the blueprint build compares the two against every route definition, the decorated ones, the imperative ones and the ones a module adds itself. A declaration that no enabled module claims stops the application with a `SetupError` that lists every such route (method and path), what it declares, and the package to enable, with its decorator and its blueprint.

  An application that declares none of these options sees no difference. An application that enabled the module that owns an option sees the same behaviour as before. An option that is not in the table is the application's own and is never checked. An application that enforces one of the listed names some other way (a middleware of its own, a gateway in front of it) says so with `stone.router.enforcedOptions`, and a third-party module registers its own option under `stone.router.guardedOptions`.

  Only an application that declared one of these options without enabling its module stops starting, which is the point: enable the module, or remove the declaration.

- 763250b: fix(http-core): an HTTP event reads its query from its url when no queryString was given

  `IncomingHttpEvent` built `query` from the `queryString` option alone. An event created from a URL that carries a query (`url: new URL('http://localhost/?name=Ada')`) answered an empty `query`, while its `path`, its `uri` and its `url.search` all carried `?name=Ada`: the event disagreed with itself. Every adapter passes `queryString`, so a served request was never affected, but a hand-built event, which is what a test builds, silently lost its query: `event.get('name')` was `undefined` and `event.query` empty. The browser event already fell back on the URL for the same reason.

  `query` is now read from the `queryString` when one was given, and from the query of the `url` otherwise. An explicit `queryString` still wins, even an empty one, so what an adapter passes is unchanged. The `queryString` property itself is left as it was given (`undefined` when it was not). The option and the README now say so.

  `@stone-js/validation` had the same kind of trap on its side, for the route parameters. `readSource(event, 'params')` answered `event.params ?? event.get('params')`. An HTTP event's `params` are the route's, so they are `undefined` until a route is resolved, which is the case for `validate({ params })` used as a kernel middleware, and the reader then fell back on `event.get('params')`, which looks for a field **named** `params` in the body the caller sent. A body `{ "params": { "id": "7" } }` passed a `params` schema that the request, with no route parameters, should have failed. An event that has `params` but no route yet now has none (`{}`), so the schema refuses what is not there. An event that declares no `params` at all (a CLI argument set, a message) is still asked for an input of that name.

  The new tests build the real HTTP event: a query read from a URL, with every accessor, with the hash left out and with an explicit `queryString` winning (also when empty or when it carries a leading `?`), and the `params` source of an event no route was resolved for, through `readSource`, `validateEvent` and `validate()` as a kernel middleware.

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

- 8ed63e4: feat(types): the module keys of a route are type-checked

  A module declares what it needs on a route under its own key (`rateLimit`, `validation`, `resource`, `auth`, `authz`, `mcp`, `contract`), and the router carries it without reading it. To stay agnostic, the router's `RouteDefinition` ends in an index signature, so every one of those keys was accepted with any value. `rateLimit: { max: 5, window: 60 }` compiled although a rule requires `by`, and so did `rateLimit: { maxx: 'many', by: 42 }`. At run time the first is counted on the caller's address, which is the one thing `@stone-js/rate-limit` argues against, and `tsc` said nothing.

  Each of the seven modules now adds its own key to `RouteDefinition` from its own package, with `declare module '@stone-js/router'`, using the type the module already accepts for the same declaration on a handler (`RateLimitInput`, `RouteValidation`, `RouteResource`, `ProtectInput`, `CanInput`, `McpInput`, `OpenApiOperation | false`). The router still names nobody. A route written as a definition is now checked: `defineRoute`, `defineRoutes`, the `definitions` of a router's configuration, and the `children` of a group.

  What stays as it was:

  - A key of a module that is not installed, and any key the application adds itself, is still accepted, because the index signature is still there.
  - The options a route decorator takes (`@Post(path, options)`, `@Controller(path, options)`) are not checked yet. The router derives their type with `Omit`, which drops every named property of a type that ends in an index signature, and fixing that narrows the router's own types, so it is left for 0.9.0.
  - Nothing is imported at run time. The augmentation is a declaration file, and the JavaScript each package ships is unchanged.

  `@stone-js/router` is now an optional peer dependency of the seven packages, for types only. Install it, which every routed application already does, and the check applies. Without it nothing changes, with one exception: an application that sets `skipLibCheck` to `false` and has no router gets `TS2307` from the package's `routeDeclarations.d.ts`. Keep the router installed, or leave `skipLibCheck` on.

  An application whose routes carry a value a module does not accept now sees it as a type error. Correct the value.

  `@stone-js/resources` also accepts what its documentation and its middleware already accepted and its types did not: a resource class, `@Get('/', { resource: TaskResource })` and `@Returns(TaskResource)`. `RouteResource` and `ReturnsInput` take a class in addition to a resource and a name. Without this the new check would have refused the documented form. No exported name is added.

  Two stale mentions are corrected along the way. `@stone-js/mcp` named the route key `openapi` in its README and comments, where the key it reads has been `contract` since the rename, and a comment in `@stone-js/rate-limit` showed a rule without `by`.

  Each package now has type tests, run by `test:types` against the built declarations under `strict` and `exactOptionalPropertyTypes`, with the forms the documentation shows that must compile and the forms that must be refused.

- 9f64c82: fix(router): the options of a route decorator are type-checked like a route definition (#263)

  The module keys of a route were type-checked when a route is written as a definition (`defineRoute`, `defineRoutes`, `@Routing`), and not when it is written as a decorator. `@Get('/notes', { rateLimit: { max: 5, window: 60 } })` compiled although a rule requires `by`, and so did `@Get('/notes', { name: 42, middleware: 12, domain: { not: 'a string' } })`. Both paradigms are supposed to say the same thing, and the declarative one was the one place where a route was not checked.

  The cause is `Omit`. A route definition ends in an index signature (it is what lets a module declare a key on a route without the router naming it), `keyof` such a type is `string | number`, so `Omit<RouteDefinition, 'path'>` excludes nothing and `Pick` over it keeps only the signature: every named member is lost. The options of `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Options`, `@Any`, `@Fallback`, `@Match`, `@Controller`, `@EventHandler` and the page decorators were all derived that way.

  `@stone-js/router` now exports `OmitKnown<T, K>`, an `Omit` that removes the members named by `K`, keeps every other named member with its type and its optionality, and keeps the signature. The route types derived from `RouteDefinition` (`DecoratorRouteDefinition`, `DecoratorGroupRouteDefinition`, `DecoratorPageRouteDefinition`, `FunctionalRouteDefinition`, `FunctionalRouteGroupDefinition`, `FunctionalPageRouteDefinition`) and the option types of the decorators use it, so a decorator takes the same keys, with the same types, as the definition form, including the keys the seven modules add from their own packages. A key nobody declared is still accepted, and still carried, as before.

  `Router` also kept its group definition typed with the default event type instead of its own, which only showed once the options were typed. It is now typed with the router's own.

  The event and the response a decorator's options are typed with default to `any` (`DecoratorRouteDefinition`, `DecoratorPageRouteDefinition`, `DecoratorGroupRouteDefinition`), where the other route types default to the router's own. A decorator is written on a class or a method that does not say which event it will receive, and a function is contravariant in its parameters, so a middleware written for `IncomingHttpEvent` (and its `next`) was refused by a default of `IIncomingEvent`. That is the form every middleware in the documentation takes, and it is what the first version of this change broke in 21 listings of the site before the default was widened. The option is still a list of middleware: `middleware: 12` is refused.

  Each package that adds a key to a route gains type tests for the decorator form, and `@stone-js/router` gains `types-tests/decorators.ts`, run by `test:types` under `strict` and `exactOptionalPropertyTypes`.

  Breaking: Before, a route decorator accepted any value under any option name (`@Get(path, { name: 42 })`, `@Post(path, { rateLimit: { max: 5, window: 60 } })`). After, the named options and the module keys are checked, so a wrong value is a compile error. Correct the value.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- 933d6e0: fix(validation): a failed validation answers 422, not 500

  Behaviour change: an HTTP application that has no error handler of its own for `ValidationError` now answers `422 Unprocessable Entity` where it used to answer `500 Internal Server Error`.

  `ValidationError` declared no status, so the HTTP error handler could not tell it from a bug: a request with an invalid body was reported as a server failure, logged as one, and invited the caller to retry an input that was never going to be accepted. The README, the documentation and the blog starters all say `422`, and that is what a client expects from a refused input. `AuthorizationError` already declares `403` the same way.

  `ValidationError` now carries `statusCode = 422`. The package stays agnostic: it declares a number and imports no HTTP vocabulary. An application that registers an `@ErrorHandler` for `ValidationError`, as the blog starters do, is unaffected: a handler of the application wins over the default.

  The default body is the error message only (`{ "error": "The given data failed validation." }` for a client that asks for JSON). The field errors stay on `error.issues` and `error.toIssuesRecord()`, so an application that wants them in the body keeps its own handler, which is now the place to change the format rather than the place that supplies the status.

  The new test boots a real application (the kernel, the router, the HTTP error handler and the validation module) and sends an invalid body, once with no error handler of the application and once with one. To run it, this package now has `@stone-js/http-core`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

- 36ce14a: fix(validation): a client cannot put a value in the place of what a route validated

  The route middleware publishes what it validated in the event's metadata, under `validatedBody`, `validatedQuery` and so on, and the documentation told handlers to read it with `event.get('validatedBody')`. `get` is a lookup of request data by field name: route parameters first, then the body, then the query string, and the metadata last. A client who sent a field called `validatedBody` in the JSON body, or `?validatedBody=...` in the query string, was read in place of the value the schema produced, so the handler received an object no schema had looked at, under a name that says it was validated. The request itself passed validation as long as its real fields were valid (a schema that does not forbid unknown keys ignores the extra one), so nothing refused it.

  The middleware now refuses a request that carries a field named like a value it is about to publish, with a `ValidationError` whose issue names the field (`body.validatedBody` or `query.validatedQuery`, code `reserved`). Handlers that still read the value with `event.get` are therefore safe, and nothing changes for a request that does not try to forge one. A route that declares no validation publishes nothing and is not affected.

  The way to read the published value is `event.getMetadataValue('validatedBody')`, which cannot be shadowed by anything the client sends. The comments of the module and the README now say so, and the README usage example is corrected: it validated with the `validate()` guard as a route middleware and read the body with `event.get('body')`, and answered 500 to a valid request. It now declares `validation` on the route and reads the validated body from the metadata.

  The new tests send real requests through the real kernel, router and middleware with a real zod schema: an honest request reads the same value either way, and a forged body field, a forged query field and a forged field on the other source are each refused. To run them, this package now has `@stone-js/http-core`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

- 805a7aa: fix(validation): a failed validation keeps the code of the rule that failed

  `ValidationIssue.code` is declared ("engine/rule code, e.g. `too_small`") and the Zod adapter fills it, but a Zod schema never reached that adapter. Zod 3.24+ and Zod 4 implement Standard Schema as well, and `resolveSchema` tried Standard Schema first. The Standard Schema adapter reads a path and a message and nothing else, so an error reached the application as an English sentence with no way to tell which rule produced it. Translating the failure for the caller of one request then took a process-wide hook on the engine, which a server answering several languages cannot use.

  A schema that has `safeParse` is now read through `safeParse`, which hands over the `code`. A schema that only implements Standard Schema (Valibot, ArkType) is read as before, and so is a native Stone.js schema. `error.issues[n].code` is now `too_small`, `invalid_type`, `invalid_format` and so on for Zod, with the same path and message as before.

  An asynchronous rule in a Zod schema (`.refine(async ...)`) still cannot be read by the synchronous validator. It used to raise a `ValidationError` saying so; it now raises the error Zod itself raises for a Promise met during a synchronous parse. Either way the value never passes unchecked.

- c6aa48c: fix(validation): validate() reads the body, the query and the route parameters as wholes

  `validate()` and `validateEvent()` read every rule with `event.get(key)`. That broke the form the README, the site and the isomorphic-validation starter all teach, in two layers.

  The first layer is when. `event.get()` asks the route for its parameters first, and the router bound the route only after its middleware had run, so `validate()` as a route middleware answered `RouterError: Event is not bound` on every request, a 500 on a valid body as well as on an invalid one. The router now gives its middleware the parameters of the request being served (see the `@stone-js/router` fix of the same release).

  The second layer was hidden under the first. `validate({ body: NewTask })` calls `event.get('body')`, which looks for a field **named** `body` inside the body. A valid body has none, so once the first defect was out of the way every valid body was rejected, and a body that wrapped itself in a `body` field was accepted instead. The route-level `validation` option never had this problem, because it already read whole sources.

  `validate()` and `validateEvent()` now read `body`, `query` and `params` as wholes, exactly as the route's `validation` option does, with the same reader. `validate({ body: NewTask })` validates the body, `validate({ query: PageSchema })` the query string (coerced by the schema), `validate({ params: IdSchema })` the route parameters, and each issue is reported under its source (`body.title`). Any other key is still one input of the event, read with `event.get(key)`, which is what a command argument or a message attribute is.

  The README example returned `event.get('body')` from the handler, which has the same problem: it now returns `event.getBody()`.

  The new tests dispatch through the real router, the real pipeline and the real HTTP event: a valid body reaches the handler, an invalid one is refused with `body.title` before it runs, a field named `body` is not the body, each source is read for the request being served, and a body field cannot stand in for a route parameter or a query value. A test that passed thanks to a hand-built event whose `get('body')` answered the whole body now uses the real event. This fix needs the router fix of the same release to read route parameters from a route middleware.

- 61df717: fix(validation): a route that names a rule set nobody registered stops the application at startup

  A route can name its rule set (`validation: 'createOrder'`, or `@Validate('createOrder')` on a handler method). The name is looked up in `stone.validation.schemas` when a request reaches the route, and a name that was never registered was a `TypeError` at that moment. The application started, passed its health check, and answered 500 to the first caller of that route. A misspelled name (`createOrdre`) was found in production, and the error did not say which route had asked for it.

  Behaviour change (an application that was badly declared now refuses to start).

  - When the application starts, every route that names a rule set is checked against the registry. A name that is not registered raises a `SetupError` that names the route (`POST /orders`), where the name is written (the route option or the `@Validate` of its handler), the name that was asked for and the names that exist. A route inside a group is reported with its full path, and the single handler of an application that has no router is checked too.
  - The check runs once the whole configuration has been applied, `afterConfigure` included, so a name registered there is accepted. When the application declares live configurations (`@Configuration({ live: true })`, `stone.liveConfigurations`), which may register names for each event, the check leaves the first request to decide, as before. It is also skipped when `stone.router.skipMiddleware` is set, because nothing then reads the name.
  - An application that registered a name from a place that runs after the check (a provider, a handler, a hook that runs per event) and that worked by accident will now be refused. Register the name in a module blueprint, in `configure` or in `afterConfigure`. The request-time `TypeError` is unchanged and stays as a backstop.
  - The module exports one new function, `refuseUnregisteredSchemas`, the hook that makes the check. It is registered by the module itself and needs no call from the application.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/core@0.8.16
- @stone-js/config@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13

## 0.8.12

### Patch Changes

- 03bf130: fix: a documented endpoint keeps its payload, and a translated app answers in the caller's language

  Found by reading a deployed contract and by building a bundle, not by reading code.

  - **The response of a documented endpoint was empty.** Writing `200: { description: '…' }` in a route's `contract` replaced the derived success response instead of describing it, so every endpoint whose author had documented it carefully lost its schema: 27 of 29 in a live API. Statuses merge per status and per field now; a _different_ success status still replaces the derived one, because an operation answering both `200` and `204` describes an endpoint that cannot exist.
  - **A request schema that normalises before it judges took the whole document down.** Requests are described as `input` and responses as `output`: a transform has no output shape, and asking for one threw out of the entire generation, so the contract endpoint answered 500 because one body trimmed a string. A schema that still cannot be described is now left out alone, and reported.
  - `$schema` no longer leaks into a document that declares OpenAPI 3.0, and an unnamed route no longer publishes `operationId: ""`.
  - **Translations discovered at build time now say which locales exist.** Content negotiation is skipped entirely when `stone.i18n.locales` is empty, so a caller asking for French got the fallback language, and under lazy loading (the default) that is how an application answers raw keys: only the resolved locale is fetched, and the resolved locale was never the caller's. The generated module declares the locales the scan found, so `Accept-Language` works with no configuration at all.
  - **`stone test` runs the framework inside the runner's module graph.** Discovery imports your modules at run time, and an installed package doing that sits outside the transform, so `import('app/Handler.ts')` reached Node directly and died on `Unknown file extension ".ts"`.
  - The three discovery middlewares are gone: `@ApiResource`, `@ValidationSchema` and `@Policy` carry their own registration, so nothing needs to read the metadata back out.
  - `ResourceContext<EventType, PrincipalType>` takes the event and the principal, `unknown` by default.

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- 35c159b: Resources declare what leaves as a schema, and hold themselves to it.

  A projection written as code answered "what does this endpoint return?" only to someone who read it
  and trusted it: nothing checked it, nothing documented it, and a field added to the model later leaked
  because a mapping was not updated. A resource now declares a **schema**, in whatever dialect the
  application already validates input with, and that one declaration does three jobs — it _is_ the
  projection (what it does not describe is not exposed), it validates the response before it is sent,
  and `@stone-js/openapi` derives the output contract from it.

  - `schema(context)` is the contract. `fragments(context)` names subsets a caller may select through a
    configurable query parameter (`?view=summary` by default), each a documented contract of its own
    rather than an ad-hoc filter.
  - `data(model, context)` is an optional, asynchronous hook resolved from the container: fetch a
    relation, translate a label, compute a total. Whatever it returns is what the schema validates.
  - `item`, `collection` and `response` are asynchronous. The previous synchronous path turned an async
    projection into `{}` without a word.
  - A breach raises `ResourceContractError` naming the field that failed. It fires on a genuine breach,
    never on a difference, since a schema strips what it does not describe. `onViolation: 'warn'` trades
    integrity for availability, explicitly.
  - The context now carries the authenticated principal and the event, so a resource deciding what a
    caller may see no longer has to be told by the handler.

  **Fixes a defect that made route-declared resources unusable with a response decorator.**
  `@JsonHttpResponse(201)` wraps the method itself, so by the time route middleware ran the handler had
  already produced a response; projecting that object produced an empty payload and dropped the status.
  The payload is now shaped in place, and the status, headers and everything else the handler chose are
  left alone.

  Also fixed, all found by consumers rather than by us:

  - `@ValidationSchema` was **invisible to TypeScript**: the barrel exported an interface and a decorator
    of the same name, and TypeScript drops a name two `export *` both provide. The interface is now
    `NativeSchema`, matching the `isNativeSchema` guard that already existed.
  - `@stone-js/auth`'s `AuthorizationError` is now `InsufficientScopeError`. It is thrown for a missing
    scope, and it shared a name with `@stone-js/authz`'s error for a policy denial, so an application
    mapping errors had to map two identical names from two packages.
  - The auth documentation described an `Authenticator` with `authenticate(event)` that was never
    shipped; it now documents `resolveUser`, which is the real extension point, and `event.getUser()`
    rather than `event.get('user')` — the principal travels through a resolver, so the generic accessor
    never reached it. The same mistake was in this module's own code.
  - Two decorator examples showed options that do not exist (`@Validation({ abortEarly })`,
    `@Authz({ abilities })`); they now show `schemas` and `resolveAbility`.

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 617bfc6: feat: `@Auth()`, `@Authz()`, `@Telemetry()` and `@Validation()`, so every module has its two activation paths

  A Stone.js module is enabled in exactly two ways, and every module must expose both: its **decorator** for the declarative API, or its **blueprint** handed to the application manifest for the imperative one. An audit of every package found 27 modules exposing both and four exposing only the blueprint. These are those four.

  ```ts
  @Auth({ secret: getString("JWT_SECRET") })
  @StoneApp({ name: "my-app" })
  export class Application {}

  // or, imperatively
  export const Application = defineStoneApp({ name: "my-app" }, [
    authBlueprint,
  ]);
  ```

  Each decorator clones its blueprint and overrides only its options bucket, the way `@I18n()` and `@Cors()` do: the blueprint stays the single source of truth for what the module declares, so the two paths cannot drift apart, and each decorated application gets its own copy instead of sharing the exported constant.

  **Breaking (pre-1.0), `@stone-js/telemetry`**: the service class `Telemetry` is renamed **`TelemetryManager`**, freeing the bare name for the decorator, exactly as `CacheManager`, `RealtimeManager` and `I18nManager` do. Rollup was already dropping one of the two `Telemetry` exports as a conflicting re-export. Update `Telemetry` to `TelemetryManager` where you import the service; the container aliases `telemetry` and `Telemetry` are unchanged, so `constructor ({ telemetry })` keeps working.

  **The documented activation was also wrong.** Three places taught `blueprint.set(authBlueprint)` from inside a `@Configuration`, which merges a fragment into the store rather than registering a module: the `@stone-js/auth` README, the website Auth page, and the `stateless-auth` blog starter. All three now enable the module on the application and keep the configuration for what it is for. The four READMEs and the Auth, Authorization and Validation pages document both paths; `authz` and `validation` documented no activation at all, and `telemetry` already documented a `@Telemetry()` decorator that did not exist.

  The two remaining blueprints without a decorator are deliberate: `stoneCliBlueprint` is the CLI's own application, and `testAdapterBlueprint` is consumed by `createTestApp()`. Neither is ever declared on an application class.

  **Also fixed, `@stone-js/node-cli-adapter`**: `@NodeConsole()` merged its options **into** the exported `nodeConsoleAdapterBlueprint` and handed that very object to every decorated class, so a second application built alongside the first inherited its options and the constant stayed dirty for the rest of the process. It now clones before merging, as every other adapter decorator already did.

- be13033: feat: a route declares what it accepts and what it exposes, and the modules do the rest

  A route definition is the one place that describes a route, so `validation` and `resource` now live there, next to the path and the handler. Each module reads the part it owns; the router carries them and does nothing with them, which is what keeps it agnostic and what will let `@stone-js/openapi` publish the contract without being told a second time.

  ```ts
  @Post('/users', { validation: CreateUserSchema, resource: userResource })
  create (event: IncomingHttpEvent) {
    const user = event.get<CreateUser>('validatedBody')
    return this.users.add(user)          // returns the domain model, whole
  }
  ```

  One schema means the body, which is what almost every route means. Several sources at once take a
  map: `{ validation: { body: CreateUserSchema, query: ListQuerySchema } }`.

  **Input.** `@stone-js/validation` contributes a route middleware that validates what the route declared before the handler runs, and publishes each **parsed** source in the event's metadata under a predictable name: `validatedBody`, `validatedQuery`, `validatedParams`. A handler reads them with `event.get('validatedBody')`, with nothing to import and no helper to remember, because `get` already falls back to metadata.

  That matters more than it looks: a schema does not only accept or reject, it coerces and strips. `validateEvent` used to compute the parsed value and throw it away, so an application validated `"42"` and then used the string. It now returns it.

  Sources are read whole, since a schema validates the payload rather than one field of it: `event.get('body')` asks for a field _named_ body inside the body, a different question. A `URLSearchParams` query is normalised into a plain object, and any other source name falls back to `event.get`, so a CLI argument set or a message attribute validates just as well.

  **Output.** `@stone-js/resources` contributes a route middleware that applies the declared resource to whatever the handler returned. A service returns its domain model, including the fields it must never expose, and the route decides what leaves. It runs on the raw return value, before any response wrapping, so it knows nothing of HTTP and works in every context. Sparse fieldsets still apply, so `?fields=id,name` narrows the output without the route changing.

  Both accept a name instead of a value, resolved from `stone.validation.schemas` and `stone.resources.registry`, and both **fail loudly on a name nobody registered** rather than silently validating nothing or returning the model unshaped.

  `@stone-js/resources` gains its two activation paths, `@Resources()` and `resourcesBlueprint`, which it needed to contribute its middleware.

  Both middlewares are a no-op on routes that declare nothing, so enabling either costs an application that does not use it one function call per request.

  ## Each module owns its key, so it works with or without a router

  `@Validate(schema)` and `@Returns(resource)` record what a handler accepts and exposes **on the
  handler itself**, under each module's own metadata key. Neither knows anything about the router, so
  both work in a routed application, a single-handler service, a CLI command or the browser. The route
  props stay available as the tidier transport when a router is in play, and win when both are present,
  because a route is then the single description of itself.

  ```ts
  @Validate(CreateUserSchema)   // in
  @Returns(userResource)        // out
  create (event) { return this.users.add(event.get('validatedBody')) }
  ```

  ## Schemas and resources as classes, registered under a name

  ```ts
  @ValidationSchema("createUser")
  export class CreateUserSchema implements IValidationSchema {
    constructor({ i18n }) {
      this.i18n = i18n;
    }
    rules() {
      return {
        body: z.object({
          email: z.string().email(this.i18n.t("validation.email")),
        }),
      };
    }
  }

  @ApiResource("user")
  export class UserResource extends Resource<User> {
    toArray(user) {
      return { id: user.id, name: user.name };
    }
  }
  ```

  `rules()` is deliberately declarative: a contract that describes itself can be read by
  `@stone-js/openapi` to publish the request schema, which a method that merely validated could not.
  There is no `messages()` method, and none is needed: the **class** is resolved by the container, so
  its constructor takes the services and `rules()` builds its schemas with them, i18n included. Zod
  already carries per-field messages; a global failure is an exception.

  A build-phase middleware in each module collects the registered classes into
  `stone.validation.schemas` and `stone.resources.registry`, with the same scan the router uses for its
  route definitions. Routes and handlers then name a schema or a resource instead of importing it, and
  openapi can walk the registries without loading anything. `defineValidationSchema` is the imperative
  counterpart, with the same dependencies.

  Nothing in either module touches HTTP, so the same schema class validates a form on the frontend:
  resolve it from the container and call `rules()`. One schema, both sides.

  ## The schema engine comes from the container too

  An application declares what to make resolvable, and the provider binds it:

  ```ts
  import { z } from "zod";
  blueprint.set("stone.validation.engines", { zod: z });

  @ValidationSchema("createUser")
  export class CreateUserSchema implements IValidationSchema {
    constructor({ zod }: { zod: typeof z }) {
      this.z = zod;
    }
    rules() {
      return { body: this.z.object({ email: this.z.string().email() }) };
    }
  }
  ```

  More elegant than importing the library at every schema, and more testable: a test hands the class a
  fake engine instead of mocking a module. The **application** names the engine and this module never
  imports one, which is what keeps it agnostic. Zod, Valibot and ArkType already arrive through Standard
  Schema, and a native schema needs no engine at all; binding a specific library here would make every
  application depend on it.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1

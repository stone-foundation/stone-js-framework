# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 2cdd1f2: refactor(errors): every error a module raises carries a stable `code`, and the modules share one base

  Of the nineteen errors the modules raise, only four carried a `code`; the other fifteen left `error.code` undefined, so a script or a log query had to parse the message. Each now sets one, as a string that does not change when the message is reworded:

  `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`.

  `RateLimitError` (`RATE_LIMIT_EXCEEDED`), `McpError`, `McpConfigurationError` and `NotificationConfigurationError` already had one and keep it. A `code` passed by the caller in the options still wins.

  `ResourceContractError` and `TelemetryError` extended `RuntimeError` while every other module error extends `IntegrationError` (itself a `RuntimeError`). They now extend `IntegrationError` too, so `instanceof IntegrationError` catches all of them.

  The configuration error of `@stone-js/auth` was the only one not spelled `*ConfigurationError`.

  ### Breaking

  - Before: `AuthConfigError` from `@stone-js/auth`, whose `name` was `'AuthConfigError'`. After: `AuthConfigurationError`, whose `name` is `'AuthConfigurationError'`. An error handler registered under the old name must use the new one.
  - Before: `error.code` was `undefined` on fifteen module errors. After: each has a stable `code`: `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`. Code that tested `error.code === undefined` to recognise them must test `error.name` or the new code.

- 0bd2ce5: refactor(api): a name exported by a Stone.js package means one thing in the whole monorepo

  Ten names were exported by two or three packages with different meanings, or described something with the name of something else. Each now says what it is.

  - `@stone-js/openapi`: `HttpMethod` (lowercase `'get' | 'post' | ...`, the OpenAPI spelling) is `OpenApiHttpMethod`. `openapiCliPlugin` and `OpenapiCliPluginOptions` are `openApiCliPlugin` and `OpenApiCliPluginOptions`.
  - `@stone-js/browser-core`: `HttpMethod` (only `'GET'`) is `BrowserHttpMethod`, and `IRoute` is `IBrowserRoute`.
  - `@stone-js/http-core`: `IRoute` is `IHttpRoute`.
  - `@stone-js/pipeline`: `HookName` is `PipelineHookName`, and `defineMiddleware`, which wraps a pipe and shares its name with the core function that registers a middleware on the kernel, is `definePipe`.
  - `@stone-js/mcp-dev`: `CommandOptions` is `McpDevCommandOptions`.
  - `@stone-js/authz`: the class re-exported from CASL as `ForbiddenError` is `AbilityForbiddenError`. `@stone-js/http-core` has its own `ForbiddenError`; both answer 403, and the test says so.
  - `@stone-js/cache`: `StoreConfig` is `CacheStoreConfig`. `@stone-js/event-bus`: `ConnectionOptions`, `ConnectionFactory` and `ConnectionThunk` are `EventBusConnectionOptions`, `EventBusConnectionFactory` and `EventBusConnectionThunk`. `@stone-js/realtime`: `ConnectionOptions` is `RealtimeConnectionOptions`.

  `HttpMethod` of `@stone-js/router` and of `@stone-js/http-core` stay, as two declarations of the same union: the router runs in a browser and cannot depend on `http-core`. A type test in `@stone-js/use-react-core` fails if they ever disagree.

  ### Breaking

  - Before: `HttpMethod` from `@stone-js/openapi`. After: `OpenApiHttpMethod`.
  - Before: `openapiCliPlugin`, `OpenapiCliPluginOptions` from `@stone-js/openapi/cli`. After: `openApiCliPlugin`, `OpenApiCliPluginOptions`.
  - Before: `HttpMethod`, `IRoute` from `@stone-js/browser-core`. After: `BrowserHttpMethod`, `IBrowserRoute`.
  - Before: `IRoute` from `@stone-js/http-core`. After: `IHttpRoute`.
  - Before: `HookName`, `defineMiddleware` from `@stone-js/pipeline`. After: `PipelineHookName`, `definePipe`.
  - Before: `CommandOptions` from `@stone-js/mcp-dev`. After: `McpDevCommandOptions`.
  - Before: `ForbiddenError` from `@stone-js/authz` (CASL's class). After: `AbilityForbiddenError`.
  - Before: `StoreConfig` from `@stone-js/cache`. After: `CacheStoreConfig`.
  - Before: `ConnectionOptions`, `ConnectionFactory`, `ConnectionThunk` from `@stone-js/event-bus`. After: `EventBusConnectionOptions`, `EventBusConnectionFactory`, `EventBusConnectionThunk`.
  - Before: `ConnectionOptions` from `@stone-js/realtime`. After: `RealtimeConnectionOptions`.

- a522a97: refactor(cloud-file,cache,queue,realtime,rate-limit): one key, one vocabulary, and a driver declared by factory

  The module is `@stone-js/cloud-file`, its decorator is `@CloudFile` and its blueprint is `cloudFileBlueprint`, but its key was `stone.filesystem` and its services were `storage` and `fileSystem`. The key and the services now carry the name of the module, so the key an application writes is the one the documentation looks up. The knowledge that `@stone-js/mcp-dev` serves to an agent says the same.

  A store that no built-in driver covers could only be added by registering it on a manager from a provider, which does not hold: the container is built again for every event, so what a provider registers during one event is gone for the next. A store is now declared where the others are, in the configuration, with a `factory` that is called on first use with the configuration of the entry and the container it is built in. The same `factory` works on a cloud-file disk, a cache store, a queue connection and a realtime connection, and `driver` becomes optional on each (`local` for a disk, `memory` for the other three). An entry with neither a known `driver` nor a `factory` is refused when the module registers. The `register` and `registerFactory` methods of the managers are unchanged.

  The rate limit manager is also bound as `rateLimitManager`, the name every other manager has.

  ### Breaking

  - Before: `blueprint.set('stone.filesystem', { disks: [...] })`. After: `blueprint.set('stone.cloudFile', { disks: [...] })`. The old key is not read.
  - Before: `constructor ({ fileSystem })` for the default disk and `constructor ({ storage })` for the manager. After: `constructor ({ cloudFile })` and `constructor ({ cloudFileManager })`; `fileSystem` and `storage` are no longer bound.
  - Before: the type `FilesystemConfig`. After: `CloudFileModuleConfig`.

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

- 54929ef: refactor: one copy of each piece of plumbing that four packages exported (#245)

  Several helpers were copied word for word into more than one package, and each copy was public. A public copy is a promise made once per package: `resolveModuleDefault` was exported by `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` and `@stone-js/realtime`, identical down to the body, and the same fault in one would have had to be fixed in four.

  - `resolveModuleDefault` (the `mod.default ?? mod` that every lazy `import('ioredis')`, `import('ws')` and `import('js-yaml')` goes through) is exported once, by `@stone-js/core`. The four modules import it from there, which they already depend on.
  - The method override of `@stone-js/node-http-adapter` and `@stone-js/gcp-cloud-functions-http-adapter` applied the same rule as `resolveHttpMethodOverride` in `@stone-js/http-core`, which the Lambda and Tencent adapters already call. Both now read the three things the rule needs from a Node request and call it, so the rule is written once. Behaviour is unchanged.
  - `@stone-js/cli` no longer exports its own `getFileHash`, a copy of the one in `@stone-js/filesystem`, which it already imports from. (`dirPath` is not a copy: it resolves a path relative to the file it is written in, so each package needs its own.)
  - The request-normalising helpers of `@stone-js/alibaba-fc-http-adapter` keep their names, which they share with `@stone-js/http-core`'s, and cannot be shared: they read Alibaba FC's plain request object, `http-core`'s read a Web request. The file now says so, and that they are in the `[internal]` tier of the surface.

  Breaking: Before, `resolveModuleDefault` could be imported from `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` or `@stone-js/realtime`, and `getFileHash` from `@stone-js/cli`. After, import `resolveModuleDefault` from `@stone-js/core` and `getFileHash` from `@stone-js/filesystem`. Nothing documents these as public API.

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

- de35793: fix(realtime): the client's connect() rejects when it cannot connect, and the client reconnects

  `RealtimeClient` waited for the socket to open and for nothing else: a refused connection, an unreachable host or a socket that closed before opening left `connect()` pending forever, and `broadcast`, `subscribe` and the other calls that connect first waited with it. A connection that was open and then dropped was never noticed (`connected` stayed true), never reopened, and the channels the client listened to were never asked for again, so an application that lost its server once stayed deaf until it was reloaded.

  `connect()` now rejects with a `RealtimeError` that names the endpoint and says what the socket reported. The failed attempt is not kept: the next call tries again. With the new `reconnect` option, on by default, a failed attempt or a dropped connection is retried with an exponential backoff that is capped and jittered (500 ms doubling up to 30 s, each wait shortened by up to half of itself; `initialDelay`, `maxDelay`, `factor`, `jitter` and `maxAttempts` tune it, `false` turns it off), the channels the client listens to are asked for again each time it is back, and `connected` is true only while the socket is open. `close()` stops it: no socket and no timer is left. The retry timer does not keep a Node process alive. A missing WebSocket implementation, or an endpoint the WebSocket constructor refuses, is a mistake and not a flaky network: it fails at once and is not retried. `stone.realtime.reconnect` carries the setting to the client the container builds.

  The state is the client's own (a socket, the channels it listens to, a timer); nothing is kept between events by the framework.

- 4413b4e: fix(realtime): the options that name a URL say which URL it is

  `@Realtime({ driver: 'redis', url: 'redis://...' })` looks like it points the Redis driver at a server, and it is the example the README, the JSDoc and the documentation gave. It does not: `url` on `@Realtime` is the endpoint the browser client connects to, it is kept out of the connection's options, and Redis was left on its default address (localhost, which is why the example seemed to work). `clientUrl` is now the name of that option, on `@Realtime` and in `stone.realtime`, with the JSDoc saying that it is not the address of Redis and where that goes (`options`, `client`, or `url` on a connection of `stone.realtime.connections`). `url` still works, with the same meaning, and is deprecated; `clientUrl` wins when both are set. Nothing is removed and nothing behaves differently.

  On the Node WebSocket adapter, `url` is documented for what it does (only its host name and port are used: the scheme and the path are ignored), and `server`, which has always been forwarded to the `ws` server (`path`, `maxPayload`, `perMessageDeflate`...), is now declared on `@NodeWs({ server })` and on the adapter configuration, so a path restriction can be written without a cast.

- 2f4aee4: fix(realtime): a message published through Redis reaches the sockets of every node, once

  The Redis broadcaster published and nothing more. The only thing that ever subscribed to Redis was a listener registered with `on()`, and the sockets a WebSocket adapter registers are not listeners: they are members of a channel in the connection store. So a message published by one process reached no socket, on any node, the publisher's own included. With two nodes behind one Redis, and a client on each, a broadcast reached neither.

  A node now joins the fan-out when it first has something to deliver to (a connection added to its store, or a listener), subscribes once to everything under its `prefix` on a dedicated connection, and hands each message it receives to its listeners and to the sockets that are members of the channel. `broadcast` publishes and does nothing else locally, so a socket of the publishing node is sent the message once, from Redis, like every other. Messages are handed over in the order they arrived, and a socket that cannot be written to does not stop the others. A node that only publishes opens one connection and subscribes to nothing. Delivery stays at-most-once, as Redis pub/sub is.

  The Redis connections now belong to the connection name instead of the broadcaster. The container is rebuilt for every event, and the broadcaster with it, and each rebuilt one opened a publisher connection (and a subscriber, if it listened) that nothing closed: on 0.8.20, five events left five connections open to Redis, and a listener registered during one event was gone for the next. One publisher and one subscriber are opened per name and shared. `await broadcaster.close()` ends them (a client the application passed as `client` is left open), for a graceful shutdown or a test.

- 3606b86: fix(router): a raw event reaches its handler, the key is read from the event's metadata

  Key routing, the light router behind `@KeyRouting()`, `@stone-js/event-bus` and the realtime gateways, takes its routing key from the raw platform event that an adapter keeps as the incoming event's metadata: `detail-type` for EventBridge, and for the WebSocket adapters. The default extractor read it with `event.get('metadata')`. But `get(key)` reads a path **inside** the metadata, so that was `metadata.metadata`, a property no adapter sets. The extractor found no key, and a raw event never reached its handler: the handler was called zero times and the platform answered an empty `{}`.

  The same slip was in `connectionOf(event)` of `@stone-js/realtime`: `event.get('metadata')?.connection` read `metadata.metadata.connection`, so a gateway method could not reach the connection that sent the frame.

  The default extractor now reads `event.metadata`, the raw event itself, and `connectionOf` reads `event.metadata.connection`. A raw event whose adapter stores its discriminant in the metadata (`detail-type`) is routed to the handler registered for it, with its `detail` as the payload, and a gateway method gets its connection.

  If you wrote your own `extractor` for `@KeyRouting()` or `@BusListener()` on the model of the documentation, check it: an extractor that reads `event.get('metadata', {})` gets an empty object, and should read `event.metadata`.

  Five tests of the key-routing handler passed only because they built a fake event whose `get('metadata')` answered the raw event, which no real event does. They now use a real incoming event, as does the `connectionOf` test, and a new one drives a gateway method through the real key-router to its connection.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- Updated dependencies [a15b7e7]
- Updated dependencies [2d1e521]
- Updated dependencies [a5dd947]
- Updated dependencies [253cf8f]
- Updated dependencies [57a2979]
- Updated dependencies [10e9121]
- Updated dependencies [a522a97]
- Updated dependencies [a522a97]
- Updated dependencies [3e4bfb2]
- Updated dependencies [b413515]
- Updated dependencies [0bff285]
- Updated dependencies [9f64c82]
- Updated dependencies [7581329]
- Updated dependencies [9b07a4e]
- Updated dependencies [dbbe0bf]
- Updated dependencies [4823864]
- Updated dependencies [dbbe0bf]
- Updated dependencies [b1826b0]
- Updated dependencies [3606b86]
- Updated dependencies [834ef64]
- Updated dependencies [e57d8bb]
  - @stone-js/config@0.8.21
  - @stone-js/router@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/config@0.8.20
- @stone-js/router@0.8.20

## 0.8.19

### Patch Changes

- a33d072: fix: work and subscriptions that outlive the event that made them

  The last two modules holding inter-request state where the framework rebuilds it. Same defect already fixed in `@stone-js/rate-limit` and `@stone-js/cache`: the driver kept its state in the instance, and the container is an execution context, rebuilt for every event.

  **`@stone-js/queue` dropped every job.** Measured on the published 0.8.18, outside the monorepo: dispatch a job, then `size()` answers `1` from the instance that dispatched it and `0` from the next one, and the worker reserves nothing. Silently, with a green suite, because a test builds the connection once.

  That reached further than the queue. `@stone-js/notifications` hands its deliveries to a queue **as soon as one is registered in the container**, so an application installing both modules had `notify()` return `{ queued: true }`, the job land in a `Map` that died with the event, and no notification ever delivered. No error, no log.

  **`@stone-js/realtime` lost its subscriptions and its presence.** A listener is registered once, usually while an adapter starts, and has to be there for every broadcast afterwards. Held per instance it was not: a broadcast reached the listeners registered during that one event and nobody else, so an adapter that subscribed at boot received nothing from then on. Presence had the same shape, a socket joining a channel was gone by the next message.

  So the state moved to where it belongs: **the driver**. `MemoryQueue`, `MemoryBroadcaster` and `MemoryConnectionStore` hold theirs, filed under the name they were configured with, so two named drivers stay apart exactly as two Redis prefixes would. Managers, providers and everything else are still rebuilt per event, unchanged.

  All three now say plainly what they are: one process wide, right for a single server and for tests, and **not** a shared queue, a shared fan-out or shared presence anywhere else. Two instances behind a load balancer each hold their own; on a function-as-a-service platform a cold start loses whatever had not run. Configure Redis there, or register your own driver.

  `MemoryBroadcaster` and `MemoryConnectionStore` gain `clear()`, because state that outlives an instance needs something able to end it, which `MemoryRateLimiter` already had.

  Five behavioural tests pin it, and every one of them fails without the fix: a job dispatched is still there for the next connection, a job filed under another name is not, a listener registered by a previous instance receives a broadcast, a connection stays joined for the next instance to find, and two drivers of the same kind stay apart.

  Closes #244.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/router@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/router@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/router@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/router@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
  - @stone-js/router@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 5e01789: **Breaking (pre-1.0)**: removed `defineI18n`, `defineCache`, `defineQueue`, `defineRealtime`, `defineEventBus` and `defineKeyRouting`

  A module is enabled in exactly two ways, and that is a universal rule of the framework: its **decorator** for the declarative API (`@I18n()`, `@Cache()`, `@Queue()`, `@Realtime()`, `@EventBus()`, `@KeyRouting()`), or its **blueprint** handed to the app manifest for the imperative one, `defineStoneApp(handler, options, [i18nBlueprint])`, which is the exact counterpart of `@StoneApp(options, [i18nBlueprint])`. These six helpers were a third path that enabled nothing: each returned an unwrapped configuration fragment (`{ i18n: … }`), and the pattern every README and docs page showed for them, `defineConfig(defineX({...}))`, **configured nothing at all**. `defineConfig` expects a function or an object carrying `configure`; handed a fragment it falls back to an empty `configure`, silently. That is what made the i18n catalogs never load.

  **Migration**: enable with the decorator or the blueprint, and configure with `blueprint.set`:

  ```ts
  // before (compiled, ran, configured nothing)
  export const AppConfig = defineConfig(defineCache({ default: 'redis', stores: [...] }))

  // after: enable on the manifest, configure with blueprint.set
  export const Application = defineStoneApp(handler, { name: 'my-app' }, [cacheBlueprint])

  export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cache', {
    default: 'redis',
    stores: [...]
  }))
  ```

  READMEs and documentation pages are updated accordingly. `defineJobHandler` and `defineKeyRoute` are untouched: they declare a module, not a configuration bucket, and keep their imperative role next to `@JobHandler` and `@KeyRoute`.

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
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/router@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/router@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/router@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/router@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/router@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/router@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/router@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/router@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/router@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Realtime" module will be documented in this file.

## Unreleased

### Refactor

- gateways now route through the kernel via the light key-router (`@stone-js/router`). `@RealtimeGateway`/`@On*` are aliases of `@KeyHandler`/`@OnKey`; the internal `RealtimeRouter` is removed. Gateway methods now receive `(payload, event)`; read the connection with the new `connectionOf(event)` helper.

### Miscellaneous Chores

- the key-router primitive moved into `@stone-js/router`; import `KeyRouter` / `createKeyDecorator` / `collectKeyHandlers` from `@stone-js/router` (was `@stone-js/key-router`).

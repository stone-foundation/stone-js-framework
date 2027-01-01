# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- aa2b8e3: feat(cloud-file): a disk can be handed a client the application already built

  Each driver built its own SDK client from the disk options, and imported the SDK to do it. An application that already holds a client (built once at start, tuned with its own retries or tracing, or running where the SDK is already loaded, as on AWS Lambda) had no way to say so: the driver built a second one beside it, and paid the import and the construction the application had already paid.

  The S3, GCS and Azure Blob drivers now accept an optional `client` on the disk, as the Redis limiter of `@stone-js/rate-limit` already does:

  ```ts
  { name: 's3', driver: 's3', bucket: 'uploads', client: s3 }
  ```

  It is an `S3Client`, a `Storage` from `@google-cloud/storage`, or a `BlobServiceClient` from `@azure/storage-blob`. A client the application supplies is left entirely alone: the driver never reconfigures it and never closes it, because whoever opened it closes it. The options that only existed to build a client (`credentials`, `connectionString`...) are then not used.

  What it spares depends on the SDK. The GCS driver imports nothing. The Azure driver imports nothing to read and write, but signed URLs still need `accountName` and `accountKey`, since the SDK does not hand a client's key back. The S3 driver still loads `@aws-sdk/client-s3` for the command classes a client is sent, which costs nothing where the application has loaded it to build the client; signed URLs take their region and credentials from that client.

  Without a `client`, nothing changes: the SDK is imported on first use and the driver builds its own client from the disk options. The new field is optional on `S3DriverOptions`, `GcsDriverOptions` and `AzureBlobDriverOptions`, so no existing configuration is affected.

  The README now documents the option. Its configuration example was also wrong: `defineConfig` takes a function, and handed a bare `{ filesystem: ... }` object it silently configured nothing. The examples now enable the module through its blueprint and configure it through `stone.filesystem`, and a test runs them.

- 0af446a: fix(cloud-file): a signed S3 upload URL binds the content type it was signed for, and the docs say what each provider binds

  `temporaryUploadUrl()` documented that the `contentType` option is bound into the signature. On S3 it was not: the AWS presigner never signs the `content-type` header unless it is told to, so a URL signed for `video/mp4` was `X-Amz-SignedHeaders=host` and storage accepted an upload of `application/zip`, or of no type at all. The driver now passes `signableHeaders: new Set(['content-type'])` to the presigner when a `contentType` is given, so the URL signs the header and S3 refuses, with `403 SignatureDoesNotMatch`, any upload whose `Content-Type` is not exactly the one in the returned `headers`. `contentLength` was already signed and still is. Checked against a local store that verifies Signature Version 4 the way S3 does, and against `@aws-sdk/s3-request-presigner` 3.0.0, 3.100.0, 3.300.0, 3.504.0, 3.726.1, 3.729.0 and 3.1091.0, which all sign the header with this option; S3-compatible stores (R2, MinIO, Spaces, OSS, COS) and a real S3 were not reached.

  **Behaviour change:** a client that uploaded to a `temporaryUploadUrl()` URL without sending the returned `content-type` header, or with another value, was accepted before and is refused now. A client that sends the returned `headers` unchanged is unaffected. Note that a browser `fetch` with a `File` body sets its own `Content-Type` when none is given, which then has to equal the signed one.

  Azure Blob: a service SAS, which is what the account key makes, cannot bind a request header, so neither the content type nor the size of an Azure upload is bound, and no driver change can make it so. The upload SAS used to carry the `contentType` as `rsct`, a parameter that only overrides the type of a _read_ response and that an upload SAS (create and write, no read) never uses; it is no longer put in the URL, and `contentType` is only returned in `headers` as a request to the client. The JSDoc of the three drivers and the README, which said the content type was bound into the signature, now say what each provider binds (key, expiry, content type, size), and that the application must read the type and the size from the storage after an Azure upload, and delete what it refuses. Google Cloud Storage already signed the `content-type` header and still ignores `contentLength`; that is now written down and pinned.

  No public type or export changes.

- dd54d4d: fix(cloud-file): a signed S3 upload URL no longer promises the checksum of an empty body

  From `@aws-sdk/client-s3` 3.729, the SDK checksums every request body by default (`requestChecksumCalculation` is `WHEN_SUPPORTED`). A presigned `PUT` URL is made before any body exists, so `temporaryUploadUrl()` returned a URL carrying `x-amz-checksum-crc32=AAAAAA==`, the CRC32 of an empty body, and `x-amz-sdk-checksum-algorithm=CRC32`. S3 compares the content a client then uploads with that checksum, so a real upload does not match what its own URL announces, and the signature covers the query string, so the client cannot drop the parameter.

  The S3 client the driver builds for itself is now created with `requestChecksumCalculation: 'WHEN_REQUIRED'`, so the signed upload URL carries no `x-amz-checksum-*` parameter and accepts any content. SDK versions before 3.729 ignore the key and never added the parameter, so the whole `@aws-sdk/client-s3` range the package accepts behaves the same. The one trade-off: `put()` through that client no longer sends the SDK's default checksum, as before 3.729.

  A `client` handed over by the application is not touched, because it is the application's. Build it with `requestChecksumCalculation: 'WHEN_REQUIRED'` if you call `temporaryUploadUrl()` with it; the option's documentation and the README now say so, and the README example does it. The GCS and Azure Blob drivers were checked and never had the problem.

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

- a522a97: refactor(cloud-file,cache,queue,realtime,rate-limit): one key, one vocabulary, and a driver declared by factory

  The module is `@stone-js/cloud-file`, its decorator is `@CloudFile` and its blueprint is `cloudFileBlueprint`, but its key was `stone.filesystem` and its services were `storage` and `fileSystem`. The key and the services now carry the name of the module, so the key an application writes is the one the documentation looks up. The knowledge that `@stone-js/mcp-dev` serves to an agent says the same.

  A store that no built-in driver covers could only be added by registering it on a manager from a provider, which does not hold: the container is built again for every event, so what a provider registers during one event is gone for the next. A store is now declared where the others are, in the configuration, with a `factory` that is called on first use with the configuration of the entry and the container it is built in. The same `factory` works on a cloud-file disk, a cache store, a queue connection and a realtime connection, and `driver` becomes optional on each (`local` for a disk, `memory` for the other three). An entry with neither a known `driver` nor a `factory` is refused when the module registers. The `register` and `registerFactory` methods of the managers are unchanged.

  The rate limit manager is also bound as `rateLimitManager`, the name every other manager has.

  ### Breaking

  - Before: `blueprint.set('stone.filesystem', { disks: [...] })`. After: `blueprint.set('stone.cloudFile', { disks: [...] })`. The old key is not read.
  - Before: `constructor ({ fileSystem })` for the default disk and `constructor ({ storage })` for the manager. After: `constructor ({ cloudFile })` and `constructor ({ cloudFileManager })`; `fileSystem` and `storage` are no longer bound.
  - Before: the type `FilesystemConfig`. After: `CloudFileModuleConfig`.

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

- f002aaf: docs(filesystem, cloud-file): the agnostic signed-URL contract says what each provider binds, and the cloud-file description names its three drivers

  `TemporaryUploadUrlOptions.contentType` said it was "bound into the signature when set", `contentLength` that it was bound "if the driver supports it", and `SignedUpload.headers` that they were the headers "so the signature validates". The cloud-file README already says what each provider does (S3 signs the type and the length, Google Cloud Storage signs the type and ignores the length, Azure Blob binds neither, so the application reads `stat()` after the upload), and the JSDoc of the three drivers was corrected; the contract itself repeated the old promise. It now says the same, and that `x-ms-blob-type` on Azure is required by the provider but is not covered by the signature. The `@stone-js/cloud-file` package description still ended with "GCS and Azure Blob to follow" although both drivers ship; it now names the three. No behaviour changes: comments and package metadata only.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/core@0.8.16
- @stone-js/config@0.8.16
- @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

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
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/filesystem@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/filesystem@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/filesystem@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/filesystem@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/filesystem@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/filesystem@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Cloud File" module will be documented in this file.

## Unreleased

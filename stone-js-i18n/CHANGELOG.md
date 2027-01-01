# @stone-js/i18n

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

- bde91f6: fix(i18n): a request that carries the locale cookie is answered, in the language of the cookie

  The locale of a request is read from the event sources in order: a route parameter, the `x-locale` family of headers, the `lang` query parameter, the `locale` cookie, then the `Accept-Language` header. On an HTTP event, `getCookie` does not answer the text of the cookie: it answers the `Cookie` object the event parsed, whose text is its `value`. The resolution handed that object to code that reads text (`candidate.trim()`), which threw `TypeError: candidate.trim is not a function`, and the request answered 500. Every request that carried a `locale` cookie failed, which is the visitor who had already chosen a language, while a request without the cookie worked. Setting `cookie: false` was the only way out, and it gave up the source.

  `resolveLocale` now reads the text of the cookie: the `value` of the `Cookie` an HTTP event answers, or the text itself from an event built by hand, as before. A cookie that holds more than text (a `$$j$$:` value is parsed into the JSON it carries) is no locale and is left out, like a locale the application does not support, so the next source answers. The order of the sources does not change, and neither does any public type: the comment of `LocaleAwareEvent.getCookie` says what an HTTP event answers.

  The new tests use the real HTTP event and a real Node server on an ephemeral port: the cookie by its default and by a chosen name, a base language (`es-MX` to `es`), a cookie among others, a JSON value, an unsupported locale, the cookie source turned off, and the order against the query parameter and `Accept-Language`. 11 of the 13 fail on the previous sources; the two that passed pin what did not change.

- ca09000: fix(i18n): the methods of I18nManager keep working when they are taken out of the service

  `I18nManager` is documented and typed (`II18n`) as a bag of functions: `t`, `has`, `number`, `date` and the others are declared as function properties, and the natural way to use a translator is to take what you need out of it: `const { t } = i18n`, or `const translate = i18n.t`. The methods were plain prototype methods that nothing bound, so the function handed over had lost its `this` and the first call failed with `Cannot read properties of undefined (reading 'i18next')` (`t`, `has`) or `(reading 'getLocale')` (`number`, `date`, ...), an error that names neither the method nor the file at fault. A measured run on the version before this change: all fifteen public methods throw when called this way.

  Every public method of the service (`t`, `has`, `getLocale`, `setLocale`, `forLocale`, `loadLocale`, `addResources`, `number`, `compact`, `currency`, `percent`, `dir`, `date`, `relativeTime`, `list`) is now bound to its instance when the instance is built, including the request-bound clone `forLocale()` returns. A destructured `t` from a request translator stays on that request's locale, and one taken from the shared instance still follows `setLocale`, because it reads the active locale when it is called.

  Nothing that worked before changes: a call made on the instance behaves as it did, and a call that used to throw now answers. The README says that the methods can be taken out of the service.

  The new tests take every public method out of a real service and call it, compare the result with the call made on the instance, check that a request translator stays bound to its locale, and fail when a new public method is added without being bound.

- f848bc9: feat(i18n): a translator bound to namespaces, structured catalog values, and a README that no longer drops the catalogs

  A UI hook on top of the translator had to re-implement four things the library did not offer. They are now in it.

  **`forNamespace(ns)`.** Returns a translator whose `t`, `has`, `items` and `object` look in `ns` (a name, or a list tried in order, the first namespace holding the key winning) when the call names none, so a view writes `t('hero.title')` instead of repeating `{ ns }` on every call. It is the sibling of `forLocale`: same i18next instance, locale binding, loaders and loaded set, and each keeps the other's binding in either order. An explicit `ns` in a call still wins. `TranslateOptions.ns` and `has(..., { ns })` now accept a list, which i18next already resolved natively but the types did not allow.

  **`items(key)` and `object(key)`.** A catalog holds lists (FAQ entries, a row of cards) and objects as well as sentences, and the only way to read them was through the raw i18next instance, which bypasses the fallback locale. `items` returns an array stored in the catalog, or an object keyed `0`, `1`, ... in numeric order, and `[]` when the key is missing. `object` returns an object, and `{}` when missing. Both go through the same lookup as `t`, so the fallback locale and a list of namespaces resolve exactly as they do for a string, and a missing key (which i18next renders as the key itself) is detected as missing instead of being returned as a list. Interpolation is not applied to nested values. They are named `items` and `object` because `list` already formats a list of strings with `Intl.ListFormat`.

  **Callable translators.** What `forNamespace` and `forLocale` hand back can be called: `t('hero.title')` is `t.t('hero.title')`, with everything the service offers on the same object (`t.items`, `t.object`, `t.has`, `t.number`, `t.date`, `t.locale`). The injected service stays the one thing to remember (`constructor ({ i18n })`): `this.i18n.forNamespace('blog')` gives the translate function a view reads best, and nothing else has to be imported. A method pulled off it (`const { items } = t`) keeps working, and `t.locale` follows a locale moved by the middleware. The service itself is deliberately not callable, because a container treats a function value as something to call. The new `Translator` type describes it, and `forLocale`/`forNamespace` are typed to return it (a superset of what they returned, so no caller changes).

  **README.** The "Configure" example used `blueprint.set('stone.i18n', { ... })`. The build plugin injects the catalogs it found into that same bucket (`stone.i18n.resources`, or `stone.i18n.loaders` when lazy) and a configuration runs after it, so replacing the whole bucket dropped them, and the application rendered raw keys without failing anywhere. A new behavioural test boots the real blueprint pipeline to prove it: the whole-bucket form loses the catalogs, while setting each option on its own key, `blueprint.add`, and `@I18n({ ... })` keep them. The example now sets one key at a time and says why. The by-hand `import.meta.glob('/app/i18n/**')` example was also fragile: a pattern starting with `/` is resolved against Vite's root, which is the generated `.stone` folder under `stone dev` (it matched nothing there, with no error) and the project folder under `stone build`. It is now written relative to the file that holds it, which behaves the same in both. The doc comments of `loadTranslations`, `i18nBlueprint` and `I18nOptions.loaders` carried the same two mistakes and are corrected.

- 37476e8: feat(i18n): a `useT` hook for React views, at `@stone-js/i18n/react`

  A page or a service takes `{ i18n }` from the container and calls `this.i18n.forNamespace(...)`. A React view has no constructor, so every application wrote the same eight lines: take the service from the container, derive a translator, memoise it. They are now a hook, `useT(namespaces?)`, taking a namespace, a list tried in order, or none for the default namespace.

  It reads the service from the container of the render in progress, so on the server each request translates in its own locale, and it derives the translator once per service, namespaces and locale: a re-render allocates nothing and a locale change hands the view a translator for the new locale.

  It is its own entry point (`./react`), so the main entry point still never loads React: the runtime bundle and the type barrel are unchanged. `react` and `@stone-js/use-react-core` are optional peers, needed only by the applications that import it. `@stone-js/use-react` and `@stone-js/use-react-native` both depend on `@stone-js/use-react-core`.

- 2e74069: fix(i18n): a response whose locale was negotiated from Accept-Language says so with Vary

  The locale of a request is read from the event sources in order: a route parameter, the `x-locale` family of headers, the `lang` query parameter, the `locale` cookie, then the standard `Accept-Language` header. `SetLocaleMiddleware` stored the answer on the event and the response went out without a `Vary` header. The same URL then answers differently for each language, and a shared cache (a CDN, a reverse proxy) stored the first caller's language under that URL and served it to everyone, unless the operator knew to add `Accept-Language` to the cache key by hand.

  `SetLocaleMiddleware` now adds `Vary: Accept-Language` to the response when the locale may have been negotiated from that header: the negotiation is on (`acceptLanguage` is not `false`), supported `locales` are configured, and the locale did not come from the route. It is announced whether or not the request carried the header, because another request would have been answered differently. It is merged into any `Vary` the response already has (a CORS `Vary: Origin`, a compression `Vary: Accept-Encoding`) rather than replacing it, through the `addVary` of the HTTP response, which i18n reaches by duck-typing: a response without `addVary` (a CLI or browser response) is left alone, and the module stays free of HTTP vocabulary.

  Behaviour change, in the safe direction: a localized HTTP response gains one header. An application that already put `Accept-Language` in its cache key is unaffected. A locale carried by the route (`param: 'lang'`, `/fr/products`) gets no `Vary`, since the URL already holds the language. When an explicit source wins (a cookie, a query parameter, an `x-locale` header) `Vary: Accept-Language` is still announced: it costs some cache fragmentation and never serves a wrong language.

  Not covered by this change: a response built for an error thrown by the handler is made after the middleware, so it does not carry the header, and the explicit sources (`Vary: Cookie`, `Vary: X-Locale`) are not announced.

  The new tests use the real HTTP event and response: the negotiated language, an existing `Vary` kept, a request without the header, two requests with different languages, a route-carried locale, a configured but absent route parameter, the negotiation turned off, no supported locales, and a response that cannot announce anything.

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

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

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
- Updated dependencies [e3eaa2d]
  - @stone-js/cli@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/cli@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/cli@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- 324b985: feat(router): read a route parameter from any layer, in one call

  A kernel or group middleware runs before routing, so reading a parameter took a three-line dance everywhere: find the route, bind it, read it. Even on the router layer, parameters are only bound after the route middleware have run. The router does the dance itself now:

  ```ts
  // A group middleware guarding /orgs/:orgCode, before any routing has happened:
  const orgCode = await router.findParam(event, "orgCode", "");

  // Or the bound route itself, for reading several things:
  const route = await router.getBoundRoute(event);
  ```

  Three properties make it safe to call from anywhere. It is a **peek, not a dispatch**: nothing is emitted, `currentRoute` is untouched, and the router's own resolution later proceeds as if nobody had looked. The match is **remembered per event**, so a guard reading `orgCode` and a locale middleware reading `lang` pay for one match, not two. And `findParam` answers the **fallback when no route matches**, because deciding that a request is a 404 is the router's job at dispatch, not the caller's at peek (`getBoundRoute` throws, since asking for a route that does not exist is a different question).

  Named in the `find*` family on purpose: `findParam` takes an event and may match, where the existing `getParam` reads the already-dispatched current route.

  `@stone-js/i18n` dogfoods it: the locale middleware asks the router the one question when the router offers it, and keeps the old dance for older routers.

  - @stone-js/cli@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16

## 0.8.15

### Patch Changes

- 97226e1: feat: an injected i18n speaks the caller's language, and telemetry says which build is answering

  **The request locale reaches every reader.** `SetLocaleMiddleware` put a bound translator on the event and left the instance alone, so code that never sees the event translated in the configured locale whatever the caller asked for: a service written `constructor ({ i18n })`, the `i18next` binding, the helpers. The middleware now moves the request's own instance to the resolved locale as well.

  That is sound because Stone.js builds the kernel and its container per event, so the instance being moved belongs to one request. Verified on a real server: `fr`, then `en`, then `fr`, each answered in its own language with no crosstalk. The event still carries the bound clone, for code that prefers to depend on nothing ambient.

  One coupling was removed on the way: the resolution chain ended on the instance's current locale, which would have made one caller's language the next caller's default wherever an instance outlives a single event, a browser application above all. `I18nManager.configuredLocale` is now that last resort: the locale the application was configured with, which never moves.

  **`/version`, next to `/health`.** A probe is asked by a platform that cannot read and needs a verdict; this is asked by a person mid-investigation and the answer is a fact:

  ```
  curl https://api.example/version
  {"name":"my-api","env":"production","platform":"aws_lambda_http","release":"2026.08.21-3"}
  ```

  `platform` earns its place: one artefact can carry several adapters, each claiming the runtime it detects, so which one won is not knowable from the outside. The release is declared through the blueprint (`stone.telemetry.version.release`), never guessed from the environment. `path: false` serves nothing, and like the probe it stays out of the published contract.

  - @stone-js/core@0.8.15
  - @stone-js/config@0.8.15
  - @stone-js/cli@0.8.15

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

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [311d395]
  - @stone-js/core@0.8.14
  - @stone-js/cli@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- 8ead718: fix: a resource can type who is asking, and a translation module says when it has nothing

  **The type parameters on `ResourceContext` were unusable, and my advice about them was wrong.** Two TypeScript rules met: a property-typed function is contravariant on its parameters, so narrowing the context in a subclass was rejected (`TS2416`), and TypeScript separately refuses a method where the base declared a property, so writing `async data (model, context) {}` was rejected too (`TS2425`) even though that is the form every example uses. Method bivariance, which I pointed at, applies to methods and `data` was not one.

  So `Resource` and `IResource` now carry `EventType` and `PrincipalType` (`unknown` by default), and the two optional hooks are declared as methods on an interface merged with the class. A resource types who is asking:

  ```ts
  class AccountResource extends Resource<
    Account,
    ResourceOutput,
    IncomingHttpEvent,
    Actor
  > {
    async data(
      account: Account,
      context: ResourceContext<IncomingHttpEvent, Actor>
    ) {
      return { ...account, actorId: context.principal?.actorId }; // typed, no cast
    }
  }
  ```

  Both forms compile, with `strictFunctionTypes` and `exactOptionalPropertyTypes` on, and a type-level check runs with the tests so it stays that way.

  **A translation module with no catalogs now says so.** It never failed: `t('SOME_KEY')` answered `SOME_KEY`, which reads like a missing entry rather than a missing module, passed every in-process test, passed the build, and reached production in the user's language. The build reports what the scan found (`i18n: 2 catalog(s), 2 locale(s) (en, fr)`) or that it found none, and the runtime warns at boot when nothing was registered, naming the three things that cause it.

  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/cli@0.8.13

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

- Updated dependencies [03bf130]
- Updated dependencies [c971168]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/config@0.8.12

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

- Updated dependencies [b2ff332]
- Updated dependencies [13cebd1]
- Updated dependencies [b568e53]
  - @stone-js/cli@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 5e01789: fix(i18n): the zero-config path actually works, and `@I18n()` enables it in one line

  Verified end to end on a real app (`@I18n()` + `app/i18n/<locale>/translation.json`, nothing else): the catalogs are discovered, the locale is resolved from the request, and translations render. Three defects stood between the module and that promise, each of which alone made every translation return its key, which reads exactly like a missing catalogue.

  - **The CLI plugin was never discovered.** Auto-discovery reads the default export of the bundle named by `stone.cliPlugin`, and `multi-entry` re-exports named exports only, so the plugin's `export default` silently vanished from `dist/cli.js`. The shared build gained a `multiEntry` opt-out, which the CLI-plugin build now uses.
  - **The generated module configured nothing.** It emitted `defineConfig(defineI18n({...}))`, but `defineI18n` returns an unwrapped `{ i18n }` fragment while `defineConfig` expects a function or an object carrying `configure`, so `configure` resolved to a no-op. It now emits a plain `stone`-wrapped blueprint, which the module scan applies directly. The README and docs page taught the same broken pattern and are corrected.
  - **Lazy catalogs broke the server build.** Lazy loaders are dynamic imports, and a server artefact is a single file, so Rollup failed with "when building multiple chunks, the output.dir option must be used". Server outputs now set `inlineDynamicImports`, which fixes any dynamic import in an app, not only i18n.

  **New `@I18n()` decorator**, matching every other module (`@Cache`, `@Realtime`, `@Queue`). The service class is renamed `I18nManager` to free the bare name, exactly as `CacheManager` and `RealtimeManager` do: update `I18n` to `I18nManager` where you import the service (the container aliases `i18n` / `I18n` are unchanged, so `constructor ({ i18n })` keeps working).

- 5e01789: feat(i18n): catalogues are found at any depth, and overlapping ones merge

  Discovery scanned `app/i18n` and nothing else, which forced every translation of
  an application into one flat directory. A catalogue is now **any directory named
  `i18n` under `app`**, found at any depth, so translations can live next to the
  code that owns them:

  ```
  app/i18n/fr/common.json                     shared across the app
  app/modules/billing/i18n/fr/invoice.json    owned by the billing module
  app/modules/crm/contacts/i18n/fr/contact.json
  ```

  Which makes overlapping catalogues the normal case, and revealed a silent data
  loss: `loadTranslations` did `resources[locale][namespace] = ...`, so a shared
  `fr/common.json` and a module's own `fr/common.json` left only the last one
  standing. Catalogues sharing a locale and a namespace now **deep-merge**, applied
  in sorted path order, so the deeper catalogue wins a conflicting key and the
  result is identical on every machine and every build. The lazy path already
  merged through i18next but applied its bundles inside `Promise.all`, letting
  import timing decide the winner; imports stay parallel, the merge is ordered.

  Four plugin options cover what the convention cannot express, none of them needed
  by a conventional project:

  | Option    | Default  | What it does                                                       |
  | --------- | -------- | ------------------------------------------------------------------ |
  | `root`    | `'app'`  | The directory walked for catalogues                                |
  | `dirname` | `'i18n'` | The directory name that marks a catalogue, for example `'locales'` |
  | `dir`     | --       | Scan exactly this one directory, no walk                           |
  | `pattern` | --       | Take the files from a glob, when nothing above fits                |

  ```ts
  i18nCliPlugin({ root: "src", dirname: "locales" });
  i18nCliPlugin({ pattern: "packages/*/translations/*/*.json" });
  ```

  `node_modules` and dotted directories are excluded from the walk and from
  `pattern`, because a dependency's translations are not your application's.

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

- 0fdf8c8: New module: `@stone-js/i18n` — framework-agnostic, cloud-native internationalization for Stone.js,
  powered by i18next with native `Intl` formatting. Zero-config: drop translations in
  `app/i18n/<locale>/<namespace>.json` and they load automatically. The request locale is resolved
  per request (custom `x-locale`/`x-lang`/`x-language` headers → query → cookie → standard
  `Accept-Language` negotiation), and a concurrency-safe, request-bound translator is exposed on the
  event. Isomorphic: the same service (translation, ICU pluralization, number/date/relative/list
  formatting) runs on the backend and the frontend.
  - @stone-js/core@0.8.6

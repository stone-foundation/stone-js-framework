# Changelog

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

- a5dd947: fix(router): a custom not-found page answers 404, not 500

  An application that declared an error page for `RouteNotFoundError` answered `500` to a URL nobody had declared. Without the page, the same request answered `404`.

  The router's own error handler matches `RouteNotFoundError` by name and knows the answer is `404`. An error page is registered under the same name, so it replaces that handler, and the React error handler then reads the status off the error. `RouteNotFoundError` carried none, so it was taken for an internal error. A wrong method had the same effect: a page declared for `MethodNotAllowedError` answered `500` instead of `405`. Robots, caches and monitoring all read that status, and the body of the page said "not found" while the status said the server had failed.

  `RouteNotFoundError` now declares `statusCode = 404` and `MethodNotAllowedError` declares `statusCode = 405`, the way `AuthorizationError` declares `403` and a rate limiter's error declares `429`. A handler that reads the status off the error, the React one included, now answers what the router's own handler does. The declaration is a `number`, so a subclass can still stand for another status.

  Nothing else changes. An error with no status is still a `500`, an error that declares one still answers it, and a page that sets its own status with `@PageStatus` still wins.

  The new test boots a real server-rendered application (the kernel, the router, the Node HTTP platform and the React error pages), asks for an unknown URL and for a wrong method, and checks both the status and the body the custom page rendered. To run it, `@stone-js/use-react` now has `@stone-js/testing` and `@stone-js/node-http-adapter` as development dependencies.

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

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a522a97: refactor(core,router): the core knows two middleware layers, and a module declares its own

  The core named the layers of every package (`'app' | 'kernel' | 'router'`) and mapped each to a blueprint key, so the core carried the vocabulary of the router, which it must not know. The core now declares `app` and `kernel` through the interface `MiddlewareLayers`, and a package that owns a pipeline adds its layer by declaration merging: the router declares `router`. The middleware of a layer other than `app` lives in `stone.<layer>.middleware`, which is where the router already kept it, so nothing changes at run time.

  `MiddlewareOptions.layer` is typed `MiddlewareLayer`, the keys of `MiddlewareLayers`, so a layer nobody declared is a type error and not a middleware that silently never runs. The default layer is unchanged (`app`, read from `stone.middleware`).

  ### Breaking

  - Before: `layer?: 'app' | 'kernel' | 'router'` in the types of `@stone-js/core`, so `@Middleware({ layer: 'router' })` compiled with the core alone. After: `layer?: MiddlewareLayer`; `'router'` compiles for a program that imports `@stone-js/router`, which declares it. A package with its own pipeline declares its layer with `declare module '@stone-js/core' { interface MiddlewareLayers { mine: 'stone.mine.middleware' } }`.

- 3e4bfb2: fix(router): an application that declares what no enabled module enforces refuses to start

  Behaviour change (startup failure instead of a route that answers everyone).

  A route that declares `auth`, `authz`, `validation`, `rateLimit` or `resource`, or whose handler carries `@Protect`, `@Can`, `@Validate`, `@Throttle` or `@Returns`, is read by a route middleware that only exists once the module that owns it is enabled. In an application that had not enabled the module, the declaration was ignored without a word. The application started, and the route behaved as if it declared nothing: a route marked `auth: true` answered anonymous callers, a route with a `rateLimit` budget served every request, a route with a `resource` returned the whole model, and a route with a `validation` schema accepted any input. The explicit guards (`requireAuth`, `requireScopes`, `authorize`) were not affected: they fail closed.

  The router now carries a table of the options a module reads (`stone.router.guardedOptions`), and each module claims its own options from its blueprint (`stone.router.enforcedOptions`), whether it is enabled by its decorator or by its blueprint. A check at the end of the blueprint build compares the two against every route definition, the decorated ones, the imperative ones and the ones a module adds itself. A declaration that no enabled module claims stops the application with a `SetupError` that lists every such route (method and path), what it declares, and the package to enable, with its decorator and its blueprint.

  An application that declares none of these options sees no difference. An application that enabled the module that owns an option sees the same behaviour as before. An option that is not in the table is the application's own and is never checked. An application that enforces one of the listed names some other way (a middleware of its own, a gateway in front of it) says so with `stone.router.enforcedOptions`, and a third-party module registers its own option under `stone.router.guardedOptions`.

  Only an application that declared one of these options without enabling its module stops starting, which is the point: enable the module, or remove the declaration.

- b413515: fix(http-core): a request keeps the host it was sent to, signed cookies are not read unsigned, and a client mistake is not logged as a server error

  Eight defects of the HTTP request and its answer, fixed together because they share the code that builds the request.

  **The request line no longer replaces the host (Node, Lambda, Tencent SCF, Cloud Functions, Alibaba FC).** The adapters built the URL with `new URL(requestTarget, 'https://<host>')`. A target such as `GET //evil.example/x`, `GET /\evil.example/x` or `GET http://evil.example/x` is read by a URL parser as a host, so `event.url`, `event.host` and the path became the attacker's: the list `stone.http.hosts.trusted` was checked against the `Host` header and then bypassed, and domain routes (sub-domains) matched the host the client wrote in the request line. The URL is now built once, by `resolveRequestUrl` in `@stone-js/http-core`: the host is the checked `Host` header, the request line only gives the path and the query, and a target that names another origin, another scheme or credentials is a `400` with an `info` line. An absolute form that names the host of the request is still served as its path. Visible change: a path that starts with `//` or `/\` is a `400`.

  **A request with no `Host` is no longer served from the host `undefined`.** It is a `400`, except for HTTP/1.0 on Node (a health check may omit it), which uses the address the server listens on (still a `400` when `stone.http.hosts.trusted` does not list it), and for an API Gateway event that carries `requestContext.domainName`, which is used.

  **The port is kept.** `Host: localhost:8080` gave `event.url` `http://localhost/...` and an `event.host` without its port, so a domain route written with a port never matched. A port above 65535 is a `400`.

  **Lambda and Tencent SCF now apply the method override as the Node adapter does.** `$method$` was accepted from any method (a `GET` became a `DELETE`), in any value (`CONNECT`), and `stone.http.allowMethodOverride` was ignored. It now applies to a `POST` only, to `PUT`, `PATCH` or `DELETE`, in any case, from the `X-HTTP-Method-Override` header or the `$method$` field, and it applies only while `stone.http.allowMethodOverride` is `true` (the default is now `false`, see the config-keys changeset). Shared as `resolveHttpMethodOverride`.

  **With `stone.http.cookie.secret`, an unsigned cookie is no longer accepted.** With a strong secret every cookie the server sets is signed, so a cookie of the request that is not signed was not set by the server, yet it was read as a plain value (a forged `session=admin`). It is now read as absent. A cookie with a wrong signature is still a `400`. Without a secret nothing changes. Visible change: once a secret is configured for the first time, cookies set earlier (and cookies set by the browser's own scripts) are not seen by the server.

  **A 5xx answer no longer carries the text of the error.** An error that declared a 5xx status (an adapter error, a database driver message) was answered with its message in the body. The body is now the standard status text (`Bad Gateway`); the detail goes to the log. A 4xx keeps its message.

  **A 4xx is no longer logged as an error.** An invalid JSON body, a refused host, a 404 or a 405 wrote an `error` line with a stack, and for invalid JSON the cause held the body the client sent (a password typed in a JSON body ended up in the logs). A 4xx is now one `info` line with the message and nothing else, on every HTTP adapter and in the router; the message of an invalid JSON body gives the position of the mistake, never the text. The default level is `error`, so a 4xx no longer shows on the console by default. A 5xx keeps the `error` line with its stack. On Cloud Functions, a body the application asked the adapter to read (`MetaBodyEventMiddleware`) that is not JSON is a `400` and one beyond the limit a `413`: both were a `500`.

  **`stone.http.json` is read by `JsonResponse` and `JsonpResponse`.** `escape`, `spaces` and `replacer` were honoured by every response except these two, so a JSON response did not escape `<`, `>` and `&` when asked to.

  **Static files with a space or an accent in their name are served.** `event.pathname` stays percent-encoded, and the middleware joined it to the root as it was: `/my%20file.txt` looked for a file with a `%20` in its name. The path is now decoded once; `..`, null bytes and dotfiles are refused after decoding, and a path that cannot be decoded goes on to the next middleware.

  New in the public API of `@stone-js/http-core`: `resolveRequestUrl` and `resolveHttpMethodOverride`.

- 0bff285: fix(router): a lazy component handler whose load failed is loaded again, not left half resolved

  A lazy component handler (`lazy: true`, with a loader in `module`) is resolved by `ComponentDispatcher.resolveHandlerModule`, which `getName` calls (route introspection, `stone route:list`). It wrote `handler.lazy = false` **before** it awaited the load, on a handler object that is shared by the route. When the load rejected (a page file gone after a deploy, a dropped network), the route was left with `lazy: false` and the loader function still standing in for the module. The next call did not load anything, took the loader for a callable and answered `"callable"`, and the route could not recover until the process restarted. The same early write also made a second caller that arrived while the first load was still running take the loader for the module.

  The handler now says `lazy: false` only once its module really is the loaded one, and the two change together in one step after the load succeeds. A load that fails leaves the handler lazy, with its loader, so the next call loads it again; two callers that ask while the page is loading both get the real name. The wrong name showed in route introspection (`Route.toJSON`, which `stone route:list` uses), the only caller of `getName`; the renderer resolves a lazy component on its own (`use-react-core`) and does not go through this method. What changes is the name that introspection reports after a failed load, which was a wrong one until restart.

  The new tests drive the real dispatcher with a loader that fails once, twice, and never, and with two callers in flight: after a failure the handler is still lazy with its loader, the next call loads the page and names it, and a page that loads is loaded once.

- 9f64c82: fix(router): the options of a route decorator are type-checked like a route definition (#263)

  The module keys of a route were type-checked when a route is written as a definition (`defineRoute`, `defineRoutes`, `@Routing`), and not when it is written as a decorator. `@Get('/notes', { rateLimit: { max: 5, window: 60 } })` compiled although a rule requires `by`, and so did `@Get('/notes', { name: 42, middleware: 12, domain: { not: 'a string' } })`. Both paradigms are supposed to say the same thing, and the declarative one was the one place where a route was not checked.

  The cause is `Omit`. A route definition ends in an index signature (it is what lets a module declare a key on a route without the router naming it), `keyof` such a type is `string | number`, so `Omit<RouteDefinition, 'path'>` excludes nothing and `Pick` over it keeps only the signature: every named member is lost. The options of `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Options`, `@Any`, `@Fallback`, `@Match`, `@Controller`, `@EventHandler` and the page decorators were all derived that way.

  `@stone-js/router` now exports `OmitKnown<T, K>`, an `Omit` that removes the members named by `K`, keeps every other named member with its type and its optionality, and keeps the signature. The route types derived from `RouteDefinition` (`DecoratorRouteDefinition`, `DecoratorGroupRouteDefinition`, `DecoratorPageRouteDefinition`, `FunctionalRouteDefinition`, `FunctionalRouteGroupDefinition`, `FunctionalPageRouteDefinition`) and the option types of the decorators use it, so a decorator takes the same keys, with the same types, as the definition form, including the keys the seven modules add from their own packages. A key nobody declared is still accepted, and still carried, as before.

  `Router` also kept its group definition typed with the default event type instead of its own, which only showed once the options were typed. It is now typed with the router's own.

  The event and the response a decorator's options are typed with default to `any` (`DecoratorRouteDefinition`, `DecoratorPageRouteDefinition`, `DecoratorGroupRouteDefinition`), where the other route types default to the router's own. A decorator is written on a class or a method that does not say which event it will receive, and a function is contravariant in its parameters, so a middleware written for `IncomingHttpEvent` (and its `next`) was refused by a default of `IIncomingEvent`. That is the form every middleware in the documentation takes, and it is what the first version of this change broke in 21 listings of the site before the default was widened. The option is still a list of middleware: `middleware: 12` is refused.

  Each package that adds a key to a route gains type tests for the decorator form, and `@stone-js/router` gains `types-tests/decorators.ts`, run by `test:types` under `strict` and `exactOptionalPropertyTypes`.

  Breaking: Before, a route decorator accepted any value under any option name (`@Get(path, { name: 42 })`, `@Post(path, { rateLimit: { max: 5, window: 60 } })`). After, the named options and the module keys are checked, so a wrong value is a compile error. Correct the value.

- 7581329: fix(router): a route constrained to a host matches the host it names, and a group's host reaches its routes

  A route declared with a `domain` never matched a real request the way it was written, in three separate ways.

  **A host parameter was never captured.** `@Get('/t', { domain: '{tenant}.example.com' })` answered 404 on `acme.example.com`, the host it was declared for. Matching and extraction disagreed: the router decided the match on the event's host and path, then extracted the parameters from `event.getUri(true)`, which a real event answers with a full URL (`http://acme.example.com/t`) while the route's regex is the host followed by the path, with no scheme. The regex never matched, `tenant` was never read, and a required parameter turned the request into a 404. The router's own tests could not see it, because they handed it an event whose `getUri(true)` answered `localhost/path`, a shape no real event has. Extraction now reads the same two values the match was decided on, the event's host and its decoded path, so `event.get('tenant')` is `acme`. Path parameters of such a route are decoded as they are on a route without a host.

  **A host with a port never matched.** A development server receives `acme.example.com:3000`, and a domain pattern is anchored, so `{tenant}.example.com` and `admin.example.com` matched in production and nowhere else. A pattern without a port now holds on every port. A pattern that spells a port out (`{tenant}.localhost:3000`) still matches that port only.

  **A group's host, and its protocol, were dropped.** `@EventHandler('/a', { domain: 'admin.example.com' })` and a `defineRoutes` entry with `domain` and `children` served every host: only a `domain` written on the method itself acted. Flattening a group wrote `domain: undefined` and `protocol: undefined` onto every child, and a key that is present wins over its parent when the two are merged, even with no value. A definition that declares neither is now left without the key. A child that declares its own `domain` still wins over its group's, as every other option does.

  Routes without a `domain` are unchanged.

  `protocol` is not changed. As a route option it is carried but never read by the router, so it does not restrict a route to a scheme: `protocolPolicy: 'force-https'` does, and is unchanged.

  An application that routes by host, a multi-tenant one above all, should update. The new tests build real `IncomingHttpEvent` instances the way the Node adapter does, through the real router and the real decorators, and `@stone-js/http-core` becomes a development dependency of this package for them.

- 9b07a4e: fix(router): the dots of a route's `domain` are dots, not wildcards

  The static part of a `domain` was compiled as regex syntax, so `.` matched any character and a route declared for `admin.example.com` also answered on `admin-example.com`, a host anyone can register and point at the application. Every character of the static part of a domain is now literal. A domain is a host name, not a pattern: a route that wrote regex syntax in the static part of its domain (`{tenant}.example.(com|org)`) must declare one route per domain, which is also what `generate()` already assumed since it prints that text as is.

  The two other defects of a route declared with a `domain` (the scheme that was in the way of the parameters, and a port that kept the host from matching) are fixed, together with a group's host, in `router-domain-constraints-match`. This change keeps the tests that were written for them against the whole kernel (`@stone-js/testing`): https and http, a host parameter with a path parameter, a literal host over a pattern, capitals, a trailing slash, a port (any, and pinned), look-alike hosts, a scheme policy, and a decoded path.

- dbbe0bf: fix(router): a duplicate route stops the application at start instead of failing every request

  Two handlers that declare the same method and path (for example two controllers with `@Get('/tasks')`) were not noticed when the application started. The router builds its routes the first time a request needs it, and the container that holds it is rebuilt for each event, so the clash threw `Duplicate route detected` on every request: `GET /health` answered 500 as well as `GET /tasks`, and nothing at start said why.

  The routes are now built once as soon as the blueprint is prepared, which is the first point where every module and every middleware that adds a route has run (the OpenAPI, telemetry and MCP routes are included). A clash makes the application refuse to start, and the error names the method, the path and both declaring handlers:

  ```
  Duplicate route detected for GET /tasks: it is declared by TasksController@list and ArchiveController@index.
  ```

  `createTestApp()` rejects with it, and a Node server exits before it listens. What counts as a duplicate is unchanged, only when it is found.

- 4823864: fix(router): findParam reads a parameter and looks nothing up

  `router.findParam(event, name)` is the one-call way to read a route parameter from any layer (a rate limiter keying on `orgCode`, a locale middleware reading `:lang`, a tenant guard). It was built on `getBoundRoute`, which binds the route fully, so reading a parameter of a route with a model binding (`bindings`) ran the model resolver: a read of the data store, for a read of the URL. The router then bound the route again at dispatch, so the resolver ran **twice** per request.

  It also ran too early. Called from a route middleware that sits before the guard (authentication, authorization), the lookup happened before the guard had a say, which is the order the router otherwise keeps on purpose: models are resolved after the route middleware, so a caller a guard refuses causes no lookup. And it replaced the raw value of the bound parameter by its model for every middleware after the peek, where the router guarantees a route middleware reads the raw value.

  `findParam` now answers the value the URI carried (or the declared default) and does nothing else. It resolves no model, stores nothing on the route, and reads the same whether it is called from a kernel middleware, from a route middleware before the guard or after it. The resolver runs once per request, at dispatch, after the route middleware, and the handler receives the model as before. A bound parameter (`:user`) reads as its raw string (`'42'`) from `findParam`, where it used to read as the model: a caller that needs the model reads it in the handler, or looks it up itself. A model that does not exist is still the dispatch's `RouteNotFoundError`, not the peek's.

  `Router.getBoundRoute()` is the bound route by name and still resolves the models; its documentation now says that the router resolves them again at dispatch, and points to `findParam` for reading a parameter. The new `Route.peekParams()` is the pure read `findParam` uses (it was a private helper of `captureParams`).

  The new tests dispatch through the real router, the real pipeline and the real HTTP event, with a resolver that logs its lookups next to the guard: a peek before the guard, after it and before routing, the raw value under a parameter's name and its alias, the next middleware still reading the raw value, one lookup however many peeks, one per request on a router that serves several, and the fallbacks (optional parameter, declared default, no route, no such parameter).

- dbbe0bf: fix(router): the same method and path on two hosts are two routes, not a duplicate

  The collection told routes apart by method and path only. `GET /` for `admin.example.com` and `GET /` for `app.example.com` were therefore reported as one route declared twice, and so was a route written with several hosts (`domain: ['a.example.com', 'b.example.com']`) or one pair of routes that differ only by protocol. Each of these answered 500 on every request.

  A route is now identified by its method, its path, its domain and its protocol, the four things its matchers decide on. Each host reaches its own handler, and two routes that share all four are still a duplicate, reported at start with the host and the protocol in the message:

  ```
  Duplicate route detected for GET /tasks on admin.example.com over https: it is declared by ...
  ```

  No application that serves requests today is affected: a pair of routes that differed only by domain or protocol could not serve a single request before, and a pair that shares all four is still a duplicate.

- b1826b0: fix(router): one application can route by path and by key, so an HTTP API and a realtime gateway share a codebase

  `@KeyRouting()` (and `@RealtimeGateway`, `@KeyHandler`, `@BusListener`) and `@Routing()` both claimed the kernel event handler, so an application that declared both refused to start with `KeyRoutingError: @KeyRouting() and @Routing() are mutually exclusive`. A service with HTTP endpoints and a WebSocket gateway had to be cut into two applications that shared Redis.

  They now work together. When both are enabled the kernel event handler is a composite that decides, event by event, and keeps nothing between two events:

  - an event the key extractor finds a routing key on (`stone.keyRouting.source`, `stone.keyRouting.extractor`) goes to the key router, and only there. A key nobody routes is ignored, or a `KeyRoutingError` when `stone.keyRouting.strict` is set, exactly as in an application that only routes by key. It is never offered to the path routes.
  - any other event (an HTTP request) goes to the path router, and only there. A path nobody routes is still a 404, a wrong method a 405.

  Nothing is configured and nothing changes for an application that enables only one of the two. The path router is resolved when the first path event needs it, so a keyed event does not pay for building the path routes, and a bundle that only routes by key still leaves the path router out. This works whichever of the two is declared first, and the console router still wins in console mode.

  An HTTP adapter next to `@KeyRouting()` without `@Routing()` still refuses to start, now with a message that says what to do: `stone.router` is also where the HTTP adapter puts its own router options, so the old message about two handlers was wrong for that case.

- 3606b86: fix(router): a raw event reaches its handler, the key is read from the event's metadata

  Key routing, the light router behind `@KeyRouting()`, `@stone-js/event-bus` and the realtime gateways, takes its routing key from the raw platform event that an adapter keeps as the incoming event's metadata: `detail-type` for EventBridge, and for the WebSocket adapters. The default extractor read it with `event.get('metadata')`. But `get(key)` reads a path **inside** the metadata, so that was `metadata.metadata`, a property no adapter sets. The extractor found no key, and a raw event never reached its handler: the handler was called zero times and the platform answered an empty `{}`.

  The same slip was in `connectionOf(event)` of `@stone-js/realtime`: `event.get('metadata')?.connection` read `metadata.metadata.connection`, so a gateway method could not reach the connection that sent the frame.

  The default extractor now reads `event.metadata`, the raw event itself, and `connectionOf` reads `event.metadata.connection`. A raw event whose adapter stores its discriminant in the metadata (`detail-type`) is routed to the handler registered for it, with its `detail` as the payload, and a gateway method gets its connection.

  If you wrote your own `extractor` for `@KeyRouting()` or `@BusListener()` on the model of the documentation, check it: an extractor that reads `event.get('metadata', {})` gets an empty object, and should read `event.metadata`.

  Five tests of the key-routing handler passed only because they built a fake event whose `get('metadata')` answered the raw event, which no real event does. They now use a real incoming event, as does the `connectionOf` test, and a new one drives a gateway method through the real key-router to its connection.

- 834ef64: fix(router): a route middleware reads the parameters of its own request

  The router bound a route to its event only after the route's middleware had run. A middleware that read a parameter through the event (`event.get('id')`, `event.getParam('id')`, `event.params`) therefore hit a route that was "not bound" yet, and every request to the route answered `RouterError: Event is not bound`, a valid one as well as an invalid one. Anything that validates, authorizes or rate-limits on a route parameter, or on a field `event.get()` finds behind one, could not work as a route middleware. (A router that is kept and dispatched several times, as the tests do, was worse: its route kept the parameters of the previous dispatch, so a middleware read somebody else's. An application served by an adapter builds its router for each event and only had the first problem.)

  The router now hands the route the raw parameters, URL and query of the event as soon as the route is resolved, before the route middleware run, so each request reads its own. The values are the strings the URI carried plus the declared defaults. Resolving a model binding (`bindings`) is still the step that comes after the middleware: it is a lookup, and a guard has to be able to refuse a caller before it happens. So inside a route middleware a bound parameter is its raw value, and the handler receives the model. A model that does not exist still answers a `RouteNotFoundError`.

  `Route.bind()` is unchanged and still resolves the models. The new `Route.captureParams()` is the first half of it, called by the router. A listener on `RouteEvent.ROUTED` can read the parameters too.

  The new tests dispatch through the real router, the real pipeline and the real HTTP event: parameters on the first and on following requests, a route parameter winning over a body field of the same name, several paths on one definition, the `HEAD` route derived from a `GET`, optional parameters and defaults, and model bindings (looked up once, after the middleware, never for a caller a middleware refuses).

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/pipeline@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [859d6ed]
  - @stone-js/core@0.8.19
  - @stone-js/pipeline@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/pipeline@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/pipeline@0.8.17

## 0.8.16

### Patch Changes

- 7b78b7a: feat: a group's policy holds for every child, and authz composes

  A policy on a group used to be replaced by the child's own, silently: the router's default merge is child-wins, which is right for most module props (a child's `contract` is its contract) and wrong for a gate. Now:

  ```ts
  @EventHandler("/", { authz: "policy.parent" })
  export class AdminController {
    @Get("/name", { authz: "platform.operate" })
    name() {} // enforced: policy.parent, then platform.operate
  }
  ```

  Both gates hold, parent first, because the group encloses its routes, the same order group middleware runs in. `authz` also accepts an array outright (`authz: ['a', 'b']`), so a route composes its own chain: a conjunction where the first denial answers, names itself, and later gates never run, since a child policy has no business running for a caller the group already refused.

  The router learned this without learning authz: a module declares its own prop composable through its blueprint (`stone.router.composableProps`), and the router flattens parent and child values in order for the declared keys only. Everything undeclared keeps child-wins, unchanged.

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

- 6d3a36e: fix: the probe escapes the API version, and a generated URL is the canonical address

  Three pilot findings, each measured before it was touched.

  - **The health probe was served under the router's global prefix** (`/v1/health`), and `/health` answered 404, where a load balancer actually looks. A probe is asked by a platform that knows no API version, and a probe that moves the day the API version does is a probe that goes dark. Routes can now say their relation to the global prefix, `prefix: string | false` on the definition (unset inherits, `false` escapes, a string replaces, per-route wins like `strict`), and both operational endpoints declare `prefix: false`. Measured on a real server under a `/v1` router: `/health` 200, `/v1/health` 404, the API untouched under `/v1`.
  - **`route.generate()` appended a trailing slash to every URL** (`/v1/openapi.json/`): an artefact of the segment loop that this router's own matching tolerates, but that a CDN, a cache or a strict gateway may treat as a different resource. Generated URLs are the canonical declared path now, root excepted.
  - **`makeIncomingHttpEvent` moved to `@stone-js/testing/http`** without its documentation following: the `createTestApp` example now states both imports, and says why `makeIncomingEvent` from the main entry is not a substitute (it builds the generic event, with no URL and no HTTP methods).
  - @stone-js/core@0.8.16
  - @stone-js/pipeline@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/pipeline@0.8.15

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
  - @stone-js/core@0.8.14
  - @stone-js/pipeline@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/pipeline@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/pipeline@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/pipeline@0.8.11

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

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/pipeline@0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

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

- b3efe5f: fix(router): group middleware runs before route middleware

  `mergeDefinitions` assembled a child's middleware as `[child, parent]`, so a route's middleware ran **before** its group's. The documentation has always stated the opposite ("group middleware first, then route middleware"), so this was the code contradicting the contract.

  Measured consequence on a pilot project: an anonymous request with an invalid body answered `422` with field-level details on a group guarded by authentication, instead of `401`. Work was done for an unauthenticated caller, and the response described the expected body shape of a protected surface, a free information leak.

  Now `[parent, child]`, verified across two nesting levels. If you relied on the previous order, move the middleware to the level where you want it to run.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- e507985: fix(core): the error-handler contract accepts what the kernel consumes

  `IErrorHandler.handle` required a fully built response type, while the intended usage (and the framework's own `RouterErrorHandler`) returns plain response options that the kernel hands to its `responseResolver`. The framework cast itself and every consumer had to reproduce that cast.

  `FunctionalErrorHandler` now returns `UResponse | ResponseResolverOptions`, a pure widening, so existing handlers keep compiling. `RouterErrorHandler` drops its internal cast accordingly.

- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/core@0.8.9
  - @stone-js/pipeline@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/pipeline@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/pipeline@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/pipeline@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/pipeline@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/pipeline@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/pipeline@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/pipeline@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/pipeline@0.8.1

All notable changes to the "Stone.js Router" extension will be documented in this file.

## Unreleased

### Features

- add the light key-router: `@KeyRouting()` / `@KeyHandler()` / `@OnKey()`, `keyRoutingBlueprint`, `defineKeyRouting` / `defineKeyRoute`. Routes events by a configurable key instead of a path, installs itself as the kernel event handler (mutually exclusive with `@Routing()`), and is tree-shaken away when unused.
- absorb the former `@stone-js/key-router` package (now deleted): `KeyRouter`, `createKeyDecorator`, `collectKeyHandlers`, `defineKeyHandler` and `KeyRouterError` ship here now. Consuming modules (`@stone-js/queue`, `@stone-js/event-bus`, `@stone-js/realtime`) import them from `@stone-js/router`.

## [0.2.1](https://github.com/stone-foundation/stone-js-router/compare/v0.2.0...v0.2.1) (2026-06-12)

### Bug Fixes

- removed Lookbehind regular expression syntax to ensure compatibility with older systems ([#18](https://github.com/stone-foundation/stone-js-router/issues/18)) ([d6dd196](https://github.com/stone-foundation/stone-js-router/commit/d6dd1960d269dfbfe56c225b6e77656247f5433c))

## [0.2.0](https://github.com/stone-foundation/stone-js-router/compare/v0.1.0...v0.2.0) (2026-03-29)

### Features

- add a protocol strategy to support global protocol forcing ([#15](https://github.com/stone-foundation/stone-js-router/issues/15)) ([4014499](https://github.com/stone-foundation/stone-js-router/commit/4014499c1383e4247d912d8538e077403ca458b1))

## [0.1.0](https://github.com/stone-foundation/stone-js-router/compare/v0.0.3...v0.1.0) (2025-06-12)

### Features

- major internal restructuring and cleanup ([#3](https://github.com/stone-foundation/stone-js-router/issues/3)) ([8fbaeca](https://github.com/stone-foundation/stone-js-router/commit/8fbaeca87265f49c925a5a96af252f17c80da8b5))

## [0.0.3](https://github.com/stone-foundation/stone-js-router/compare/v0.0.2...v0.0.3) (2025-01-21)

### Features

- add component route runner ([dcb1dec](https://github.com/stone-foundation/stone-js-router/commit/dcb1dec66c9e996e5c030f78d90c59b8a8a33287))

## 0.0.2 (2025-01-10)

### Features

- implement router ([f8abb83](https://github.com/stone-foundation/stone-js-router/commit/f8abb83c37fe480e42cabc3da7fe0734d13cab4c))

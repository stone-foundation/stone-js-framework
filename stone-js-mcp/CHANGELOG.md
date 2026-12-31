# @stone-js/mcp

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 56ebf8e: fix(authz): the policy samples in the documentation run, and the tests of mcp type-check

  The two policy samples in `@stone-js/authz` read the route parameter with `event.get('id')`. A policy runs as route middleware, before the router has bound the route's parameters, so that call throws (`Event is not bound`) and the request answers 500 for every caller, the author included. The samples now ask the router, `router.findParam(event, 'id')`. Three more samples were wrong in the same way: `@Policy` defined a method nothing calls (`update (user, post)`, where the framework calls `authorize (event)`), `@Authz` destructured the user that `resolveAbility` receives whole, and `constructor ({ authz })` named a service that is bound as `authorizer`. Each sample is now mounted on a real application and called by real requests.

  Only documentation comments and tests change, so nothing behaves differently once installed. The tests of `@stone-js/mcp` also type-check now: `tsc --noEmit` over the package goes from 17 errors to none.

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

- a522a97: feat(openapi,mcp): stone.openapi.route, and how the public routes are protected

  The two contract routes had two keys (`specPath`, `docsPath`) and no way to put a guard on either, so an application that did not want its contract public had no option but to not use the module. They are now one key, `stone.openapi.route`, which takes the path of the JSON document, or `{ json, docs }`. Each of the two is a path, `false` (the route is not served) or an object with an optional `path` and any route option: `auth`, `authz`, `rateLimit`, `middleware`. The defaults are `/openapi.json` and `/docs`, and both stay public unless the application says otherwise, as before.

  An application that turns the document off and serves the explorer has to say where the explorer finds it (`swaggerUi.specUrl`): it refuses to start otherwise, with an error that names the key. The documentation of `@stone-js/openapi` and of `@stone-js/mcp` now says who can read what: the contract is public by default, and each MCP tool goes through the guard chain of its own route.

  ### Breaking

  - Before: `specPath: '/api.json'` and `docsPath: '/api-docs'` (or `docsPath: false`). After: `route: { json: '/api.json', docs: '/api-docs' }` (or `route: { docs: false }`), and `route: '/api.json'` when only the document moves. The old keys are not read.
  - Before: no guard could be set on a contract route. After: `route: { json: { auth: true }, docs: { auth: true } }`.

- c3a3ebf: fix(mcp): a tool announces the arguments its route reads

  Behaviour change: `tools/list` now announces more arguments for a route that validates a query or names its body in a map of sources, and it announces the path parameters of a route that validates a bare schema.

  An agent only knows what `tools/list` says. A route validating `{ query: Schema }`, or a schema class whose `rules()` answers a map of sources, was announced with its path parameters alone: the agent called it without the query fields, and was told "The given data failed validation." with no field name. The same happened to `{ body: Schema }`, and the other way round a bare `validation: Schema` (the body) was announced without the path parameters, so the agent never learned which organisation or record the call was about and the route then failed to match.

  The input schema is now what the route reads, from what the call can deliver. Arguments travel as they always have: path parameters fill the path, and the rest goes in the body for `POST`, `PUT` and `PATCH` and in the query string for any other method. So a tool announces its path parameters plus the fields of the `body` schema, plus the fields of the `query` schema when the method carries no body. A `params` schema refines the description of the path parameters. `required` is the union of the path parameters and the required fields. A `query` schema on a method that carries a body is not announced, because the call has no way to put an argument there; announcing it would promise a field the route never receives.

  An application that states `mcp.inputSchema` is unaffected, and so is one with no validation: both keep what they had. An agent that called a tool without the newly announced required fields now learns before the call that they are needed, where it used to be refused after it.

- d10436c: fix(mcp): tools/list shows the tools the caller can reach

  `tools/list` answered every caller with the whole catalogue: the name, the description and the input schema of every tool, including the ones behind `auth`, a scope, an ability or a policy. A tool call already went through the route's own chain, so the tool could not be used, but a caller who is not allowed to call a tool could still read what it is called, what it does and what data it takes. For an anonymous caller that is the shape of the whole service.

  The list is now worked out for the caller who asks. For each tool, the guards its route already declares are asked on the caller's own credentials, on an event shaped like the tool's call, and the handler is never run:

  - `auth: true` or `@Protect()`: listed for a signed-in caller. A scope (`auth: 'tasks:write'`) is listed for a caller who holds it.
  - `authz` as an ability (`{ action, subject }` or `@Can(action, subject)`): listed for a caller whose ability allows it.
  - `authz` as a policy, on a tool that takes no argument: listed for a caller the policy accepts. On a tool that takes arguments the policy may read them, so the tool stays listed and the call decides.

  A guard that cannot be asked without the call or without a side effect leaves its tool listed: a middleware an application wrote, `rateLimit`, validation. A guard that fails instead of answering does the same. Hiding a tool by mistake is worse than listing it, because the call is guarded either way. `tools/call` is unchanged: a tool that was not listed is refused by its route exactly as before.

  `stone.mcp.filter` is now called with the request being answered as a third argument, `filter(tool, route, event)`, and may return a promise. It runs after the default and can only remove more tools. An application whose existing `filter(tool, route)` ignores the third argument is unaffected.

  Behaviour change: `tools/list` no longer returns tools the caller cannot reach. An application that relied on an anonymous `tools/list` showing everything should guard the endpoint (`stone.mcp.route`) or read the list as a signed-in caller. `@stone-js/auth` and `@stone-js/authz` are now optional peer dependencies, read when installed.

- 48629ef: fix(modules): safer defaults for resources, mcp, auth, authz and openapi

  Eight defects found by the 0.9.0 audit, each shown by a request sent to a real application. Nothing exported is renamed, no existing configuration key changes, and two options are added, both optional.

  **`@stone-js/resources`**

  - `onViolation: 'warn'` published the model. It logged the breach and returned the raw data, so the one setting meant to trade integrity for availability sent every field the schema hides (`{"id":1,"passwordHash":"SECRET-HASH","internal":true}`). It now answers with what the schema declares of the data, at every depth, without the values that broke the contract, and the log line says so. A schema that does not say which fields it exposes (a union, a record, a dialect whose fields cannot be read) leaves nothing to answer with, and is refused as under `throw`.
  - A handler that returned an error response on a `resource` route (`notFoundHttpResponse({ error })`) had the error body projected against the model schema and answered 500. A response with a status of 400 or more now goes out as the handler wrote it.

  **`@stone-js/mcp`**

  - A tool that failed answered an anonymous caller with the text of the exception (`password=hunter2` in a connection error). An error that carries a 4xx status keeps its message, because it is what the route's HTTP endpoint answers and an agent needs it to explain a refusal. Anything else answers `The tool failed.`, a failure that is not a protocol error answers `Internal error`, and the reason goes to the log next to the tool's name.
  - A batch of 2000 calls in one request was run whole. `stone.mcp.maxBatch` (new, default `100`) bounds it, and a larger batch is refused with 413 before any tool runs. `0` refuses batches, `Infinity` lifts the limit.
  - A request from a browser page on any site was served. `stone.mcp.allowedOrigins` (new, default none) lists the origins that may call the endpoint, and a request that carries an `Origin` header which is not listed is refused with 403. Agents and SDKs send no `Origin` and are not affected. `'*'` accepts any origin.

  **`@stone-js/auth`**

  - `auth` was not composable: `auth: true` on a route inside a group that said `auth: 'admin'` replaced the group's requirement, and a token holding only `read` reached it. The scopes of a route are now added to the group's (declared composable, like `authz`), and `true` is not asked for as a scope. A group written with `defineRoutes` or with `@Controller` behaves the same.
  - A 401 had no `WWW-Authenticate` header. `AuthenticationError` carries `Bearer`.
  - The kernel middleware read `event.getHeader` on every event, so a command or a queued job failed with `The error handler for TypeError is not provided`. An event that is not an HTTP request goes through.

  **`@stone-js/authz`**

  - The kernel middleware read `event.getUser` on every event and failed the same way for a command or a queued job. It lets such an event through.

  **`@stone-js/http-core`**

  - The `ForbiddenError` of CASL, re-exported by `@stone-js/authz`, declares no status, so the adapters that read the status off the error answered 500 where the Node error handler (which tells classes apart by name) answered 403. `errorStatusCode` reads the name too, for `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError` and `MethodNotAllowedError`.

  **`@stone-js/openapi`**

  - The `/docs` explorer loaded `swagger-ui-bundle.js` from `unpkg.com/swagger-ui-dist@5` with a floating major and no `integrity`. It now loads release 5.36.0 with the `sha384` digest of the script and of the stylesheet, and `crossorigin="anonymous"`. A `swaggerUi.version` of your own loads without a digest, as before.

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

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- 4cbaf6e: fix(mcp): a tool call is made by the caller who made the request

  A tool call reaches its route through `router.dispatch()` on a new event. That event carried the caller's headers and cookies, but not what the kernel had already established about them: who they are (`auth`), what they may do (`ability`), their locale and translator. The kernel's middleware does not run a second time on it, so the route saw nobody.

  The effect depended on how the route is protected:

  - A route that requires an authenticated caller (`auth: true`) or an ability (`authz`) refused a valid caller with "Authentication required.".
  - A policy that decides by the caller's identity, for example one that refuses a suspended account whose token is still valid, had no identity to refuse. Over HTTP the route answered 403; through the MCP endpoint it was served.

  The new event now carries the metadata and the user resolver of the request it stands for. A caller who is refused over HTTP is refused through MCP, and a valid caller is served.

  An application that exposes tools through `@stone-js/mcp` and protects routes with `@stone-js/auth` or `@stone-js/authz` should update.

  The new test boots a real application (the kernel, the router, `@stone-js/auth`, `@stone-js/authz` and the MCP module), signs two real tokens, and compares what the same route answers over HTTP and through the agent endpoint. To run it, this package now has `@stone-js/auth`, `@stone-js/authz` and `@stone-js/testing` as development dependencies.

  - @stone-js/openapi@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- 6b76c36: fix(mcp): read the option the ecosystem publishes, and derive the answer's shape

  **Two packages of the same version disagreed on a name.** `@stone-js/mcp` derived a tool's description from `route.getOption('openapi')`, while `@stone-js/openapi` publishes its contract under `contract` (its own `CONTRACT_OPTION`), renamed so a specification's name would not sit in the router's vocabulary. An application declaring `contract:` on two hundred routes therefore had every one of its tools exposed **without a description**, silently, because nothing here was looking at the right key. Reported by a pilot reading the code. Two tests encoded the old name, which is how it survived.

  **And the answer's shape is derived now, not only stated.** `outputSchema` used to come from `mcp.outputSchema` or nothing at all. It now falls back to the resource the route publishes, through `@Returns` or the route's own `resource`, read and converted by `@stone-js/openapi`: the same package that builds the document a human reads, so a tool and a contract describing the same answer cannot describe it differently. A resource named rather than pointed at is resolved through `stone.resources.registry`, the registry the runtime projects through, so a tool describes the shape a caller actually gets.

  Three limits, on purpose:

  - **Only an object schema is published.** MCP carries structured output as an object, and a resource answering a bare array is a real thing; wrapping it would invent a shape the application never declared. That route gets no `outputSchema`, which stays the honest answer.
  - **The declaration still wins.** `mcp.outputSchema` overrides the derivation, as it does for every other field.
  - **`@stone-js/openapi` remains optional.** Without it the derivation does not happen, a debug line says so, and the tool works.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/openapi@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/openapi@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

- 77ac39f: feat: your routes as tools an AI agent can call

  `@stone-js/mcp` exposes an application's existing routes over the Model Context Protocol. **A tool is a route that said so:**

  ```ts
  @Post('/notes', { mcp: 'create-note' })
  create (event: IncomingHttpEvent) { }
  ```

  Nothing is registered twice and nothing is described twice. `tools/list` is derived from the router, and a `tools/call` is dispatched **back into the router**, so the rate limit, the authentication, the authorization and the validation that guard the route are the ones that guard the tool. That is the whole permission model, and it is deliberately not a model: a module that called the handler directly would turn every annotated route into a way around its own guard, and nothing would report it. The caller's headers travel with the call, so the bearer an agent was given is the bearer the route authenticates. An agent acts for someone, and that someone is the principal.

  **It is one POST route.** No socket, no event stream, no session: the client posts JSON-RPC, the server answers JSON, the connection closes. A stream is only needed for what a server sends unprompted, and an API exposing its own routes sends none of it. So this runs unchanged on a long-lived Node server, on a Lambda, or at the edge.

  Everything a tool needs is derived from what the application already declared, and every source is optional. The name falls back to the route's name, the description to its `openapi` summary, the input schema to its validation schema converted through `@stone-js/openapi` (an optional peer), and failing that to the route's own path parameters. An application with the full stack writes almost nothing; one with none of it still gets working tools. A tool with no description is exposed **and logged**, because an agent reading a bare name will guess, and it guesses worst on the routes that write; `stone.mcp.requireDescription` leaves those out instead.

  Declared on the route, or on the handler with `@Tool`, the same shape as `@Validate` and `@Returns`. Activated by `@Mcp()` or by `mcpBlueprint`, never a third helper. The endpoint is a route, so it is protected like one, through `stone.mcp.route`.

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/openapi@0.8.17
  - @stone-js/config@0.8.17

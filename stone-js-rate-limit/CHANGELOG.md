# @stone-js/rate-limit

## 0.8.21

### Patch Changes

- 3e4bfb2: fix(router): an application that declares what no enabled module enforces refuses to start

  Behaviour change (startup failure instead of a route that answers everyone).

  A route that declares `auth`, `authz`, `validation`, `rateLimit` or `resource`, or whose handler carries `@Protect`, `@Can`, `@Validate`, `@Throttle` or `@Returns`, is read by a route middleware that only exists once the module that owns it is enabled. In an application that had not enabled the module, the declaration was ignored without a word. The application started, and the route behaved as if it declared nothing: a route marked `auth: true` answered anonymous callers, a route with a `rateLimit` budget served every request, a route with a `resource` returned the whole model, and a route with a `validation` schema accepted any input. The explicit guards (`requireAuth`, `requireScopes`, `authorize`) were not affected: they fail closed.

  The router now carries a table of the options a module reads (`stone.router.guardedOptions`), and each module claims its own options from its blueprint (`stone.router.enforcedOptions`), whether it is enabled by its decorator or by its blueprint. A check at the end of the blueprint build compares the two against every route definition, the decorated ones, the imperative ones and the ones a module adds itself. A declaration that no enabled module claims stops the application with a `SetupError` that lists every such route (method and path), what it declares, and the package to enable, with its decorator and its blueprint.

  An application that declares none of these options sees no difference. An application that enabled the module that owns an option sees the same behaviour as before. An option that is not in the table is the application's own and is never checked. An application that enforces one of the listed names some other way (a middleware of its own, a gateway in front of it) says so with `stone.router.enforcedOptions`, and a third-party module registers its own option under `stone.router.guardedOptions`.

  Only an application that declared one of these options without enabling its module stops starting, which is the point: enable the module, or remove the declaration.

- 92b817c: fix(rate-limit): a limiter factory receives the container it is built in

  A limiter declared with a `factory` was called with its own configuration and nothing else. A limiter that counts in a store the application owns (a table, a client the application already built) needs that store, and the application's services live in the container. The only way to reach the container from a factory was to register the limiter by hand from a provider, which is the workaround this module itself says does not survive: the container is rebuilt for every event.

  The factory is now called as `factory(config, container)`. The container is the one of the event the limiter is built in, so `container.make('table')` reads the service the application registered. The change is additive: a factory written as `() => ...` or `(config) => ...` keeps working untouched, and the built-in `memory` and `redis` drivers are called the same way and ignore it. The exported `RateLimiterFactory` type declares the second parameter. The README example shows it, and a test runs that example through a real kernel.

- 7879068: fix(rate-limit): a route with a budget answers an empty response like a route without one

  A handler with nothing to say returns `undefined` or `null`, and the platform resolves that to an empty `200`. On a route that carried a `rateLimit` budget the same handler answered `500`. The route middleware wraps the handler, so it receives the value the handler returned, before the kernel has turned it into a response. When it went to publish the `RateLimit-*` headers it read `setHeader` from that value, and reading a property of `undefined` or `null` throws. The request had been counted and was within its budget, and the caller still got an error.

  The budget headers are now published only on an answer that can carry them. An answer that cannot, an empty one included, goes through exactly as it came, with the same status and body as the route without a budget. A response the handler built still receives `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` as before, and a caller past its budget still gets a `429` with `Retry-After`.

  An application with a handler that returns nothing on a route that carries a budget should update.

  The new test boots a real application (the Node HTTP platform, the router and this module), serves each kind of handler answer on a route with and without a budget, and compares the two. To run it, this package now has `@stone-js/node-http-adapter` and `@stone-js/testing` as development dependencies.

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

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- Updated dependencies [800d94a]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [a5dd947]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [3e4bfb2]
- Updated dependencies [0bff285]
- Updated dependencies [541a050]
- Updated dependencies [73fd240]
- Updated dependencies [7581329]
- Updated dependencies [9b07a4e]
- Updated dependencies [dbbe0bf]
- Updated dependencies [4823864]
- Updated dependencies [dbbe0bf]
- Updated dependencies [b1826b0]
- Updated dependencies [3606b86]
- Updated dependencies [834ef64]
- Updated dependencies [e57d8bb]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/router@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- 865579c: fix(http-core): the published types resolve for a strict consumer

  `@stone-js/http-core` referenced `send`, `accepts` and `range-parser` from its **published** declarations while their `@types/*` sat in `devDependencies`. So a consumer compiling with `skipLibCheck: false`, which is what a careful team turns on, got three `TS7016` errors from inside our own package and had to install type packages it never asked for.

  The three are `dependencies` now, which is what a package referencing them from its public API owes its consumers. Measured on a real install from the registry: those were the only three errors of that kind across every published entry point.

  Also in `@stone-js/rate-limit`, the guard that decides whether a value identifies a subject is now a **type guard**. It already made `String(value)` safe, and the comment said so; saying it in the type says it to the compiler instead, which is what the analyser was asking for.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- aa3f3b5: fix(rate-limit): a subject that stringifies to `[object Object]` is not a subject

  `String(value)` answers `'[object Object]'` for anything that never defined its own `toString`, and that string makes a perfectly good bucket key. So every caller whose subject happened to be an object landed in the same bucket and spent each other's budget: two strangers, one limit, no error, no warning, every test green.

  Two doors led there. A principal whose `id`, `sub` or `userId` is an object, which is what several database drivers hand over. And a request field declared as the subject, `by: 'email'`, arriving as an object because a client sent one.

  Such a value is now refused as a subject, so the request falls back to the address bucket, which is this module's designed degradation and which warns. A value carrying its own `toString`, an object id from a driver, a `Date`, an array, still says something distinct and is kept.

  Also: what a rule bills is now written once as a label rather than three times as the same conditional, which is what put `enforce` over the complexity limit.

  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

- d7ddd44: fix: a limiter that never limited, and a cache that never cached

  Both modules built their manager in a service provider, and a provider registers with the container. The container is an execution context: it is rebuilt for every event. So the manager was rebuilt for every event too, taking its state along.

  Measured on a real Node HTTP server before the fix. A route declaring `{ max: 2, window: 60 }`: five requests, five `200`s, with `RateLimit-Remaining: 1` on every one of them, because the memory limiter arrived empty each time. A route setting then reading a cache key: the read never saw the write, so `remember` recomputed on every request. Both silent, both with a green test suite, because a test builds the manager once.

  Counters and cached values have to outlive the event that produced them, by definition, so both managers are now process-scoped: the provider reuses the published instance instead of replacing it, and the container merely gets a handle on it. After the fix, on the same server: `200, 200, 429`, and a cache read that sees the previous request's write.

  The same shape exists in `@stone-js/queue` (a memory connection holds the queued jobs) and `@stone-js/realtime` (a memory broadcaster holds the subscriptions). Both are tracked separately, to be fixed with their own measurement rather than by analogy.

- d7ddd44: fix: a rule that names no subject says so out loud

  `by` is required, and the type says so. It says so to TypeScript only, and Stone.js is JavaScript as much as TypeScript: a vanilla application would have kept the silent default this module exists to argue against, which is the very failure the requirement removes.

  A rule arriving without a `by` is now enforced on the caller's address, as before, and logs what it is doing and how to say it on purpose:

  > Rate limit rule declares no `by`, so it is counted on the caller address. Name the subject it should belong to, or write `by: 'address'` to say you meant it.

  Nothing is waved through, nothing throws, and the one decision this module cares about is visible in a log rather than absent from a type nobody checked.

- d7ddd44: feat: a subject the application resolves, and a `by` nobody can forget

  Three fixes to subject resolution, from a pilot's report, all of the same family: a limiter must never break the route it protects, and must never degrade in silence.

  **`by: '<field>'` answered 500 on a routed application.** It read the field through `event.get()`, which consults the route parameters first, and on the router layer parameters are bound only _after_ the route middleware have run. So a declared budget raised `RouterError: Event is not bound` on the very route it was protecting, for a body field just as much as for a path parameter. Fields are now read through the router's own `findParam` (asked through the container, so this module still imports no router), then the body, then the query, and every read is wrapped: whatever fails, the request falls back to the address bucket instead of failing.

  **`by` accepts a function**, `(event) => string | undefined`. It is the honest answer for everything a field name cannot reach, a claim in a token, a header an edge signs, a lookup an earlier middleware did, and it means this module never has to guess where an application keeps its subject.

  **`by: 'user'` had no principal to bill.** Enforcement runs before authentication on purpose, so nothing has resolved one yet, and the rule fell back to the address bucket at ten times the limit: a budget of three allowed thirty, with no error, no log, and every test green. There is now `stone.rateLimit.principal`, a resolver an application points at whatever already knows; the default reads `event.getUser?.()` and takes its `id`, `sub` or `userId`; and any rule that names a subject the request does not carry logs a warning naming the rule. The behaviour was always right, the silence never was.

  **`by` is now required.** The only default it could have is `'address'`, which is the single thing this module argues against in its own documentation, so a rule that omitted the word quietly meant the opposite of what was recommended, and nothing in a review showed it. Whoever wants the address writes `'address'`, and it becomes a decision on the page. This is a type-level change: every existing rule needs the word, and none changes behaviour by gaining it.

  Also: a limiter an application builds itself is declared with the others, `limiters: [{ name: 'mine', factory: () => myLimiter }]`, instead of being registered on the manager from a provider, which did not survive the container being rebuilt. And `RateLimitError` carries the stable code `RATE_LIMIT_EXCEEDED`, so an application maps a refusal to its own error envelope without importing this package into its error handler.

- d7ddd44: fix: state that outlives an event belongs to the store, not to the framework

  Both modules built their manager in a service provider, and a provider registers with the container. The container is an execution context: it is rebuilt for every event. So the manager was rebuilt too, taking its state along, and neither module did what it existed to do.

  Measured on a real Node HTTP server. A route declaring `{ max: 2, window: 60 }`: five requests, five `200`s, with `RateLimit-Remaining: 1` on every one, because the memory limiter arrived empty each time. A route setting then reading a cache key: the read never saw the write, so `remember` recomputed on every request. Both silent, both with a green suite, because a test builds the thing once.

  **The fix is not to hold state where the framework can see it.** The container being ephemeral is the design, and on a function-as-a-service platform it is also the truth: a cold start restarts everything. Anything the framework kept between events would be per warm container there, so a count would be wrong, unshared and reset unpredictably, while looking correct in development. That is the same class of failure as the bug itself.

  So the state moved to where it belongs: **the store**. A driver owns its own backing, because a store is the persistence boundary and choosing one is choosing where the state is kept. The memory limiter and the memory cache store now hold theirs, filed under the name they were configured with, so two named stores stay apart exactly as two Redis prefixes would. Managers, providers and everything else are rebuilt per event, unchanged.

  Both memory drivers now say plainly what they are: one process wide, right for a single server and for tests, and **not** a shared limit or a shared cache anywhere else. An application that needs one across instances configures Redis, or registers its own driver with `limiters: [{ name, factory }]`, which is the seam for counting in the store a deployment already runs on.

  After the fix, on the same server: `200, 200, 429`, and a cache read that sees the previous request's write.

  One more consequence of a container rebuilt per event, and it predates this change: the Redis driver rebuilt its **client** with it, so a busy server opened a TCP connection per request and kept opening them. A connection is a resource, not state, since the counters are in Redis and rebuilding a client loses nothing at all. `@stone-js/rate-limit` now opens one connection per **connection target**, shared by every limiter pointing at it, with `disconnect()` to close them for a graceful shutdown or a test. A client the application supplies is left entirely alone: whoever opened it closes it.

  `@stone-js/cache`, `@stone-js/queue` and `@stone-js/realtime` have the same connection behaviour, unchanged here and tracked with their state issue, so each is fixed with its own measurement rather than by analogy.

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- 2c11b54: feat: rate limiting, declared on the route and keyed on the subject

  `@stone-js/rate-limit` enforces a budget declared where the route is declared, on the router layer and outside every other route middleware: rejecting a caller past its budget is worth nothing once authentication has run, the database has been read and the mail provider called.

  ```ts
  @Post('/auth/code', { rateLimit: { max: 3, window: 900, by: 'email' } })
  sendCode (event: IncomingHttpEvent) { }
  ```

  **The rule the module exists to serve: throttle the subject, not the address alone.** A per-address quota assumes one address is one person. On mobile networks using carrier-grade NAT, the norm across much of the world, hundreds of unrelated subscribers share one public address, so the quota refuses legitimate users at random and hardest where the audience is largest. The budget therefore belongs to the account, the mailbox or the phone number, and the address keeps a much looser bucket whose only job is to stop one machine enumerating subjects in bulk. A request carrying no subject is billed to that looser bucket, so a malformed request cannot spend an account's budget and omitting a field is not a way to buy an unlimited one.

  A budget on a group holds for every child alongside the child's own, through `stone.router.composableProps`, each counted in its own bucket so neither spends the other's allowance. A group rule is copied onto each child, so `scope` names a bucket shared across routes when the intent is one ceiling rather than one per route. `@Throttle` declares a budget on a handler method, for a command or a queue consumer that has no route at all.

  `memory` is always available and needs no configuration, `redis` counts in one round trip with no read (the window index is part of the key, so a new window is a new key and the old one expires by itself), and a deployment can register a limiter for the store it already runs on. `hit` receives the limit rather than holding it, so a driver that refuses through a conditional write pays nothing for a refusal.

  A refusal answers `429` with `Retry-After`, and the error carries its own status rather than an HTTP shape, so a CLI or a queue consumer reads it directly. Within budget, `RateLimit-*` headers report the budget closest to being exceeded. No forwarded header is read unless the application names it trusted: one is client-spoofable unless an edge overwrites it, and reading one by default would hand every caller an unlimited supply of identities. Ports are stripped from addresses, since a port is per connection and leaving it in fires only on the callers well-behaved enough to reuse a keep-alive connection. Subjects are hashed, and a refusal is logged without the subject, the address or the body.

  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16

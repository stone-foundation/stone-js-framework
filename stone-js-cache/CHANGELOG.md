# Changelog

## 0.8.21

### Patch Changes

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

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- Updated dependencies [800d94a]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [541a050]
- Updated dependencies [73fd240]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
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

- d7ddd44: fix: a limiter that never limited, and a cache that never cached

  Both modules built their manager in a service provider, and a provider registers with the container. The container is an execution context: it is rebuilt for every event. So the manager was rebuilt for every event too, taking its state along.

  Measured on a real Node HTTP server before the fix. A route declaring `{ max: 2, window: 60 }`: five requests, five `200`s, with `RateLimit-Remaining: 1` on every one of them, because the memory limiter arrived empty each time. A route setting then reading a cache key: the read never saw the write, so `remember` recomputed on every request. Both silent, both with a green test suite, because a test builds the manager once.

  Counters and cached values have to outlive the event that produced them, by definition, so both managers are now process-scoped: the provider reuses the published instance instead of replacing it, and the container merely gets a handle on it. After the fix, on the same server: `200, 200, 429`, and a cache read that sees the previous request's write.

  The same shape exists in `@stone-js/queue` (a memory connection holds the queued jobs) and `@stone-js/realtime` (a memory broadcaster holds the subscriptions). Both are tracked separately, to be fixed with their own measurement rather than by analogy.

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

- Updated dependencies [9f074f8]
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
- @stone-js/config@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Cache" module will be documented in this file.

## Unreleased

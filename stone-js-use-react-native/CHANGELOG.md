# @stone-js/use-react-native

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

- ea807fa: refactor(api): three internals leave the public barrel

  `internalUseReactBlueprint`, `internalUseReactNativeBlueprint` and `STONE_BRAND_COLOR` were exported from the package index although nothing outside the package may rely on them: the first two assemble the package's own blueprint, the third is the CLI banner's colour. They are no longer reachable from the package entry point.

  ### Breaking

  - Before: `import { internalUseReactBlueprint } from '@stone-js/use-react'`. After: not exported. Merge `useReactBlueprint`, or declare the options you need.
  - Before: `import { internalUseReactNativeBlueprint } from '@stone-js/use-react-native'`. After: not exported. Merge `useReactNativeBlueprint`.
  - Before: `import { STONE_BRAND_COLOR } from '@stone-js/node-cli-adapter'`. After: not exported.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- f80b388: fix(use-react-native): the `/navigation` entry shares the renderer's modules, so the README's root example runs

  The first navigation example of the README, `registerRootComponent(() => <StoneNativeStack />)` with `StoneNativeStack` imported from `@stone-js/use-react-native/navigation`, failed at launch with "No screen stack yet".

  The root component is mounted outside every event, so it has no service container and reaches the screen stack through the one the build phase publishes in a module variable (`currentStack`). The package is built as several bundles, and `dist/navigation.js` is one of them, so that `@react-navigation/native` stays optional. A bundle of its own inlines every module it imports: it carried a second copy of the hooks and of that module variable. The build phase filled the copy inside `dist/index.js`, which is the one `.` resolves to, and the navigator read the other one, which nothing ever filled. The test suite imports `src/`, where there is a single module, so it could not see it.

  `dist/navigation.js` now imports what it needs from `./index.js` instead of carrying a copy: `useScreens` and `useScreenStack` are the renderer's own, and so is the state they read. The two entry points share one module in a bundler that resolves the package's `exports` and in one that does not, because the import is a path next to the file and not the package name. The same applies to `UseReactNativeError`: the navigator throws the class the main entry exports, so an `instanceof` on it recognises it. The exports of both entries are unchanged.

  An application that mounts `StoneNativeStack` at the root, as the README shows, should update. An application that uses `StoneNativeApp`, from the main entry, was not affected.

  The new test imports the built package through both entry points, as an application does, boots a real application with the router and the adapter, mounts the README's example, and checks that the README still contains it as written.

- cc6f6d6: fix(use-react-native): the native navigator reaches the stack the build published

  `StoneNativeStack`, the root navigator the README recommends, threw "No screen stack yet" on a device after the build had published the stack. Reported against 0.8.20 by a large product built with Stone.js, and reproduced from the published tarball.

  **Cause.** The navigator is a bundle of its own, `dist/navigation.js`, so that `@react-navigation/native` and its native dependencies stay optional. A bundle is a copy: `currentStack` was compiled into it a second time, with its own `let current`. The build phase calls `setCurrentScreenStack` from the renderer bundle (`dist/index.js`), so only that copy was ever filled, and the navigator, mounted at the root where there is no event and so no container, read the empty one. Inside a screen the container answers, which is why only the root failed.

  **Fix.** The stack is kept under a `Symbol.for` registry key instead of a variable of the module, so every copy of the module reaches the one stack: the navigator's bundle, and a second installed copy of the package too. The public surface is unchanged.

  **Why no test saw it.** Every suite loaded the source once, as one module graph, and most gave the navigator a context above it, so the root case never ran across two copies. The new suite loads the module twice with the registry reset in between, which is what two bundles are, and mounts the navigator at the root with no context. Both new failing cases reproduced the production error before the change. The same scenario run against the `dist` of the published 0.8.20 throws "No screen stack yet", and against the rebuilt `dist` it renders.

- 6174ca3: fix(use-react-native): `StoneNativeStack` shows the screen Stone pushed

  `StoneNativeStack` declared one `<Stack.Screen>` per screen of Stone's stack and nothing else. A native stack navigator does not move when its list of declared screens grows: declaring a screen says that it exists, and the navigator's own state decides which one is on display, which only changes when an action is dispatched. So the application launched on its first screen and stayed there. A `navigate('/tasks')` resolved the route, ran its loader, put the screen on Stone's stack, and the user kept looking at the home screen. Only a reset showed the new screen, by accident: the navigator starts again from its first declared screen when it is left with none.

  The component now asks the navigator for the screen on top of Stone's stack, by name, every time it changes (`navigate(key, undefined, { pop: true })` on a container reference): a `push`, a `replace`, a `reset` and a `goBack` all end with the right screen on display, and a screen already in the navigator is gone back to instead of being stacked a second time. It also does so once the container is ready, for a screen that was already there at launch (a deep link opening a page on top of the home page). What Stone removed needs no action, because the navigator drops a route whose screen is no longer declared. A swipe back is unchanged: it is reported to Stone, and the navigator is already where Stone then is.

  Nothing changes in what an application writes: `StoneNativeStack` takes the same options.

  An application that uses `StoneNativeStack` should update: until it does, navigation from a screen changes Stone's stack and not the display.

- db24f32: fix(use-react-native): `useScreens()` no longer loses a screen pushed before it subscribes

  `useScreens()` read the stack when the component rendered and subscribed to it in an effect, and it never read the stack again once subscribed. A screen pushed between those two moments reached nobody: the stack held it, the component showed nothing, and nothing pushed afterwards would wake it up, because the next push only reports the stack as it is then.

  That window exists in a real application. `registerRootComponent` mounts the root component while the adapter is still resolving the launch intent, and which of the two finishes first is the platform's to decide. When the intent won the race after the first render, `StoneNativeApp` and `StoneNativeStack` both stayed on their `fallback` for good, a splash screen that never ended. The `@stone-js/use-react-native/navigation` bundle carries its own copy of the hook, and it had the same defect.

  The hook now reads the stack again right after it subscribes, so the launch screen is shown whichever finishes first. It keeps the same array when nothing moved, so the usual case does not render one more time. The same read also fixes a component that is handed a different stack: it used to keep showing the screens of the first one.

  Nothing changes for an application: no new export, no signature change. An application that stayed on its splash screen on some launches should update.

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

- Updated dependencies [a522a97]
- Updated dependencies [9f8ed31]
- Updated dependencies [5e2fa3a]
- Updated dependencies [e57d8bb]
- Updated dependencies [c4a56a8]
- Updated dependencies [b11fac0]
- Updated dependencies [b11fac0]
  - @stone-js/use-react-core@0.8.21
  - @stone-js/use-view@0.8.21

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

- 00f45f8: fix(use-react-native): the root component works, and the published subpaths carry their types

  Two defects in the renderer's public surface, both found by a pilot running the framework on a
  device, and both invisible from inside this repository.

  **`StoneNativeApp` could not be mounted where the documentation says to mount it.** It reads the
  screen stack through the service container, and the container is scoped to an event.
  `registerRootComponent` mounts the root before any event exists and outside every one that follows,
  so there is no container there: the first render threw `useStone(): no Stone context found` and the
  application red-screened at boot. Every starter mounts it exactly that way.

  Nothing caught it because every test in this package supplied a context, and `expo export` proves a
  bundle, never a boot. A component that cannot work without a context passed its suite by always
  being given one.

  The stack is now published where the build phase decides it, so a component outside every event can
  reach the same object. This is not a second source of truth: a navigation stack spans events by
  nature and was already a singleton on the blueprint. Inside a screen the container still wins,
  because inside an event it is authoritative. The new tests mount the root with no context above it,
  which is the case that ships.

  **Four published subpaths declared a `types` file that does not exist**: `@stone-js/use-react/cli`,
  and `use-react-native`'s `cli`, `metro` and `navigation`. A single-entry build whose source sits in
  a folder emits a folder, so `src/navigation/index.ts` becomes `dist/navigation/index.d.ts` and never
  `dist/navigation.d.ts`. The code resolved, so nothing failed; only the types were missing, and
  `StoneNativeStack`, the navigator the documentation recommends, imported as `any` with untyped
  options.

  A new `check:exports` runs in CI and fails when an `exports` target points at a file that is not
  there. It was verified by putting the broken path back and watching it refuse.

- Updated dependencies [998a38c]
- Updated dependencies [00f45f8]
- Updated dependencies [e3eaa2d]
- Updated dependencies [4b115a9]
  - @stone-js/cli@0.8.20
  - @stone-js/react-native-adapter@0.8.20
  - @stone-js/use-react-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/browser-core@0.8.20
  - @stone-js/use-view@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/cli@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/react-native-adapter@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/use-react-core@0.8.19
  - @stone-js/use-view@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/use-react-core@0.8.18
- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/router@0.8.18
- @stone-js/browser-core@0.8.18
- @stone-js/use-view@0.8.18
- @stone-js/cli@0.8.18
- @stone-js/react-native-adapter@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-core@0.8.17
  - @stone-js/cli@0.8.17
  - @stone-js/react-native-adapter@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/use-react-core@0.8.17
  - @stone-js/use-view@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/cli@0.8.16
  - @stone-js/react-native-adapter@0.8.16
  - @stone-js/use-react-core@0.8.16
  - @stone-js/use-view@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/browser-core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/router@0.8.15
- @stone-js/browser-core@0.8.15
- @stone-js/use-view@0.8.15
- @stone-js/use-react-core@0.8.15
- @stone-js/cli@0.8.15
- @stone-js/react-native-adapter@0.8.15

## 0.8.14

### Patch Changes

- 627de9f: feat(use-react-native): the native navigator, wired

  `StoneNativeApp` shows the screen on top of the stack, which is what makes a first run work with
  nothing installed. It is the floor. The platform's own transitions, the swipe-back gesture, the
  hardware back button, and a screen keeping its own state while another covers it are things only a
  native navigator gives you, and none of them can be imitated in JavaScript. Until now the README
  explained how to wire one yourself; `StoneNativeStack` is that wiring, shipped.

  ```tsx
  import { registerRootComponent } from "expo";
  import { StoneNativeStack } from "@stone-js/use-react-native/navigation";

  registerRootComponent(() => (
    <StoneNativeStack screenOptions={{ headerShown: true }} />
  ));
  ```

  Nothing about a page changes. Each Stone screen becomes a native one, keyed by its own identity so
  the navigator keeps its state as the stack grows, and titled from the page's `head`.

  **The one thing worth understanding is a single comparison.** There are two stacks and one truth: the
  router owns navigation, so Stone's stack is the truth and the navigator displays it. A screen can then
  leave the navigator for two reasons, and only one needs answering. A swipe back removed it without
  telling Stone, so Stone still has it on top and it gets popped. A `useGoBack` or a `reset` popped it
  already, and the navigator is only catching up with a render it was given: popping again would eat the
  screen underneath. Comparing the departing screen's key with what Stone now has on top separates the
  two exactly, with no flag to keep and no window in which a fast double-back does the wrong thing. It
  is `shouldPopStone`, exported, and it is the part to read before writing your own navigator.

  **Behind `/navigation`, and depending on nothing.** React Navigation declares `react-native` as a
  peer, package managers install peers, `react-native` brings Metro, and Metro brings a version of
  `image-size` with two unpatched advisories: declaring these packages, even as optional peers, failed
  `pnpm audit --audit-level=high` for the whole workspace. So they are described by ambient
  declarations instead, the same conclusion the adapter reached about `react-native` itself, and the
  package's main entry imports nothing from them. An application that is happy with the floor installs
  nothing; one that wants the navigator runs `npx expo install`.

  **What is verified, and what is not.** The rule has nine cases against a real screen stack, and the
  component's wiring has seven with React Navigation stood in for: what a navigator _does_ with a screen
  is its business, and reproducing it under a test runner would test their library with ours. Resolution
  and bundling are verified for real: the starter bundles to Hermes bytecode for iOS and Android with
  the navigator in place, and to the web target too, so the whole chain can be seen in a browser tab
  before a device is involved. The transitions and the gesture themselves need a device, and nothing
  here pretends otherwise.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [13915d4]
- Updated dependencies [311d395]
  - @stone-js/router@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/use-react-core@0.8.14
  - @stone-js/cli@0.8.14
  - @stone-js/react-native-adapter@0.8.14
  - @stone-js/use-view@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/use-react-core@0.8.13
- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/router@0.8.13
- @stone-js/browser-core@0.8.13
- @stone-js/use-view@0.8.13
- @stone-js/cli@0.8.13
- @stone-js/react-native-adapter@0.8.13

## 0.8.12

### Patch Changes

- 68a1acd: feat(starters): the mobile starters are Stone.js applications, in both paradigms

  The React Native starter was the proof of concept that unblocked the mobile work, and it still
  looked like one: a hand-written adapter in its own `adapter/` folder, a screen of green and red
  self-checks instead of an application, and Expo's default blue icon on the home screen. It also
  came alone, while every other starter comes as a declarative and an imperative pair.

  **Both paradigms now, and they are the same application twice.** `basic-react-native-declarative`
  enables the router, the adapter and the renderer with four decorators;
  `basic-react-native-imperative` does it with one `defineStoneReactNativeApp` call and two
  blueprints, and writes its page with `definePage` instead of `@Page`. Neither wraps the other.

  **The same identity as the web starters.** Same welcome screen, same words, same "Obsidienne &
  Braise" palette following the device's light or dark appearance, and the same Portal mark, drawn
  from the brand's own geometry. The icon, the splash, the Android adaptive layers and the favicon are
  the Portal too, so a phone's home screen shows Stone.js rather than Expo's placeholder. What differs
  from the web is only what a phone does differently: `View` for `div`, a `StyleSheet` for a
  stylesheet, `Linking` for an anchor.

  **The 300 lines of hand-written adapter are gone**, replaced by the packages that now exist:
  `@stone-js/react-native-adapter` and `@stone-js/use-react-native`, wired the documented way.
  `metro.config.js` is `withStone(getDefaultConfig(__dirname), __dirname)`, so the module manifest is
  collected before Metro bundles and nothing lists a screen.

  **And the tests are real.** They boot the kernel, the router, the adapter and the renderer under
  Node, send a deep link through the adapter's own navigation source, and assert what landed on the
  navigation stack: the route, the title `head` produced, and that an unknown route surfaces as a
  screen rather than a crash. Verified on both starters: 4 tests each, a clean `tsc --noEmit`, and an
  `expo export` producing Hermes bytecode for iOS and Android.

  **One addition to the renderer made that possible.** `@stone-js/use-react-native/metro` now exports
  `writeManifest` alongside `withStone`. `withStone` covers every way Metro can start, but Metro is
  not the only thing that needs `.stone/modules.ts` to exist: `tsc --noEmit` on a fresh clone reads
  the entry's `import { modules } from './.stone/modules'` before Metro has ever run, and so does a CI
  step that type-checks without bundling. The starters' `typecheck` script generates it first, which
  is why a fresh clone type-checks instead of failing on a missing import.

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
- Updated dependencies [c971168]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12
  - @stone-js/use-react-core@0.8.12
  - @stone-js/use-view@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/browser-core@0.8.12
  - @stone-js/react-native-adapter@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- 4f99eaa: docs(use-react-native): the fastest loop on a native application is a browser tab

  Expo serves a React Native application to a browser through `react-native-web`, with Fast Refresh,
  and the same code then runs on a device untouched. That is the loop most of a mobile application
  should be built in, and nothing said so.

  Verified rather than assumed: the official starter was bundled for the web target, and the whole
  chain goes through, adapter and renderer included. It is documented as opt-in, because the web
  target needs `react-dom` and `react-native-web`, which a native-only application has no reason to
  carry.

  Documented with its limits, which is the part that makes the loop trustworthy: `react-native-web`
  covers the core primitives, not every native module, so a screen built on the camera, on secure
  storage or on a native gesture handler still has to be tried on a device. Use the browser for the
  domain, the navigation and most of the interface; use a device before believing anything about the
  parts that are actually native.

- b2ff332: feat(use-react-native): a native application stops listing its modules

  A web application never lists its pages: the build collects them. A native one had to, and that
  was the last place the mobile story asked for something the other platforms do not. The reason was
  never conceptual, it was the bundler: collection is a bundler question, the web build asks Vite for
  `import.meta.glob`, and Metro has no such thing and would not understand one.

  So the question is answered before any bundler runs. `withStone` wraps a Metro configuration,
  collects everything under `app/` and writes `.stone/modules.ts`: real static imports, which is what
  Metro needs to see, extensionless so per-platform files (`HomePage.ios.tsx`) still win as they
  would for hand-written code, and sorted so the file is byte-identical between two runs on the same
  tree. Only rewritten when it changed, because Metro watches what it bundles and an identical
  rewrite would ask it to reload for nothing.

  ```js
  // metro.config.js
  const { getDefaultConfig } = require("expo/metro-config");
  const { withStone } = require("@stone-js/use-react-native/metro");

  module.exports = withStone(getDefaultConfig(__dirname), __dirname);
  ```

  ```ts
  import { modules } from "./.stone/modules";

  stoneApp({ modules }).run();
  ```

  **It hooks into `metro.config.js` on purpose.** Metro loads that file whatever brought it up, so
  `expo start`, `expo run:ios` and an EAS build all get the generation without anyone remembering to
  ask. A command could not make that claim. It runs at Metro start rather than continuously, so
  adding a page to a running dev server means restarting it; editing one needs nothing.

  **And the CLI gains a `native` target**, auto-discovered from this package, so there is one
  vocabulary across platforms: `stone dev native` and `stone build native` collect the modules and
  hand the rest to `expo start` and `expo export`. Deliberately thin: Expo and Metro own native
  bundling, and producing an installable application stays `expo run:ios` or an EAS build, which need
  a native toolchain and are better commands than a wrapper would be. It is also the first target
  registered by a module rather than by the CLI, which is what the registered-targets work was for.

  **One CLI change, and it removes the last hardcoded path from a command.** A `self-hosted` target
  now declares what `stone serve` should launch, through `devEntry`, exactly as it already declared
  where `stone preview` starts from. The React target names its generated Vite server; the native
  one names nothing, because Expo's own process is the dev server and there is nothing left to
  supervise. `stone serve` no longer knows any target's file layout.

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
  - @stone-js/use-react-core@0.8.11
  - @stone-js/browser-core@0.8.11
  - @stone-js/react-native-adapter@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/use-view@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- f90647b: feat: `@stone-js/use-react-native`, so your pages become native screens

  The renderer half of the mobile story. A page that answers `/tasks/:id` behind an HTTP adapter
  answers it on a phone too, with the same decorator, the same loader, the same layout, the same
  error pages and the same hooks. What changes is where the result goes: a browser replaces a
  document, a phone pushes a screen onto a stack.

  Everything before that last step comes from `@stone-js/use-react-core` unchanged, which is
  what the extraction was for. This package is small because of it.

  **A stack, as plain state.** `ScreenStack` holds the screens, with `push`, `replace` and
  `reset` semantics and nothing else: no React, no navigation library. That is deliberate. It
  means the navigation semantics are testable without a device, and it means the display is
  yours to choose. `StoneNativeApp` shows the top screen with nothing to install, so an
  application runs the moment the packages are installed; a native navigator
  (`@react-navigation/native-stack`) drives itself from the same object and brings what only it
  can bring: the platform's transitions, the swipe-back gesture, and a screen keeping its own
  state while another covers it. The README shows that wiring. This package imports nothing but
  React and Stone.js, so it adds no native module and no build step of its own.

  Navigating goes through the router (`useNavigate`), never straight to the stack, so a route's
  middleware and loader run exactly as they would for a deep link. `reset` empties the stack
  before navigating rather than travelling as an intent, because the router's navigation API
  carries whether to replace and nothing more, and inventing a third channel for it would be a
  fiction.

  Two smaller decisions worth knowing. `NativeViewEngine` implements the agnostic view contract
  with the screen stack as its host, which is exactly what that contract's host parameter was
  generalised for, and it refuses `renderToString` loudly rather than returning something
  meaningless, so an application misconfigured for SSR says so. And a page's head has nowhere to
  go on a device, so its title becomes the screen's title and the rest is dropped.

  Also included: `NativeRuntime` under the same `reactRuntime` alias the web runtime uses, so a
  component asking for the runtime gets the one for the platform it is on; `@UseReactNative()`
  and `useReactNativeBlueprint` as the two activation paths; and `defineStoneReactNativeApp`
  with the same signature as its web counterpart, so an application moving to a phone changes
  which function it calls and nothing else.

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
- Updated dependencies [318cbf5]
  - @stone-js/router@0.8.10
  - @stone-js/use-view@0.8.10
  - @stone-js/react-native-adapter@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/use-react-core@0.8.10
  - @stone-js/browser-core@0.8.10
  - @stone-js/config@0.8.10

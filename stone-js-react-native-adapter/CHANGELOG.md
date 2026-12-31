# @stone-js/react-native-adapter

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- c1b49e7: refactor(core): the kernel no longer knows a URL, and no longer names an event `request`

  Two words of a platform were left in the kernel, which is meant to know none: `urlFingerprint(method, url)` took a `URL`, and the kernel bound every incoming event twice, as `event` and as `request`. A command, a queue message and a scheduled tick are events, not requests, and none of them has a URL.

  - `urlFingerprint` is no longer exported by `@stone-js/core`. Its only two callers each build the same string themselves now, in `IncomingHttpEvent.fingerprint()` and `IncomingBrowserEvent.fingerprint()`: the method and the path with its query string, base64-encoded. The identity the generic `IncomingEvent.fingerprint()` builds is unchanged. The two platforms still cannot disagree about what identifies a page, which is what the shared function was for (a server render and its hydration keying on different strings made the page refetch what it had been sent): `@stone-js/testing` now builds a real HTTP event and a real browser event for the same page, for paths with a query string, accents and non-latin characters, and requires the two fingerprints to be equal.
  - The kernel binds the incoming event as `event` and nothing else. `container.make('request')` still works exactly as before in the contexts where the word is true: `@stone-js/http-core` registers `HttpRequestAliasHook` on `onEvent` in `httpCoreBlueprint`, which every HTTP adapter starts from, and the browser and React Native adapters register `BrowserRequestAliasHook` (new in `@stone-js/browser-core`). It is the same object as `event`, bound before any hook or middleware the application adds. In a context that is neither (a command line, a queue worker) `request` is no longer bound, and an application that asked for it there was asking for a word that was never true.

  `@stone-js/testing` gains a spec per case, on real applications booted through the full kernel: the alias in an HTTP application, ahead of the application's own `onEvent` hook, on every event and not the first; the alias in a browser application; and the absence of it where nothing registers it. Run against the previous kernel, the last one fails.

- 2680434: refactor(adapters): `*AdapterAdapterConfig` is `*AdapterEntryConfig`, and the API Gateway WebSocket adapter is `AwsApiGatewayWs*`

  Seventeen adapters exported an interface whose name repeated a word (`NodeHttpAdapterAdapterConfig`): it described one entry of `stone.adapters`, so it is now named for that. The WebSocket adapter for API Gateway is the only AWS adapter without the `Aws` prefix; it now has it, like `AwsLambdaAdapter` and `AwsLambdaHttpAdapter`.

  The WebSocket route-key constants `CONNECT`, `DISCONNECT` and `MESSAGE` were exported from the package with names too generic to say where they come from; they are prefixed.

  ### Breaking

  - Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
  - Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
  - Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).

- e0375c4: refactor(react-native-adapter): the platform id is `react_native`, like every other platform id

  `REACT_NATIVE_PLATFORM` was `'react-native'`, the only platform id written with a hyphen. Every other id (`node_http`, `node_console`, `aws_lambda_http`, `browser`, ...) uses an underscore, and a blueprint key or a platform-gated middleware that names a platform has to guess the spelling otherwise.

  ### Breaking

  - Before: `stone.adapter.platform` was `'react-native'` on a React Native app. After: it is `'react_native'`. Read it through the exported constant (`REACT_NATIVE_PLATFORM`) and nothing changes for you; a literal `'react-native'` compared with the platform id, written by hand in an app or a module, must become `'react_native'`.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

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

- 00f45f8: fix(react-native-adapter): a deep link reaches the route it names, and the resolver stops crashing at boot

  Two defects reported by a pilot running the framework on a device, both of them in the one file that
  turns a native cause into an event.

  **A deep link carrying the application's own scheme did not reach the route it names**, and the worst
  case answered `200`. A custom scheme is not a _special_ scheme, so WHATWG parsing reads the first
  segment as an authority: `myapp://discover` came out as host `discover` with an empty path and the
  router served `/`, while `myapp://orgs/klere` came out as `/klere` and answered 404. The first is the
  dangerous one, because nothing looks wrong: the user simply lands on another screen. The pilot proved
  it not by the status code but by which service the resolved screen called, and a test asserting only
  `200` would have passed over it.

  Everything after a custom scheme is now read as the path, which is what every platform delivers and
  what every deep-link router does. The event keeps the scheme it arrived with, so a handler that wants
  to know a deep link brought it here still can. `http` and `https` are untouched: there an authority
  really is one.

  Three tests and three fixtures encoded the old behaviour, treating a first segment as a throwaway
  host, which is exactly the convention that produced the bug. They now describe what a phone delivers.

  **The default linking resolver crashed the application at boot.** It did `await import('react-native')`,
  and building an ESM namespace evaluates **every** getter on React Native's index, including deprecated
  modules such as `PushNotificationIOS` whose native half is not linked on a fresh Expo prebuild:
  constructing one threw `new NativeEventEmitter() requires a non-null argument` before the first screen.
  It reads `Linking` through `require` now, which runs one getter, and falls back to the dynamic import
  where there is no `require`.

  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/browser-core@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/router@0.8.18
- @stone-js/browser-core@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-core@0.8.17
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
  - @stone-js/browser-core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/router@0.8.15
- @stone-js/browser-core@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/router@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/router@0.8.13
- @stone-js/browser-core@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/browser-core@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/browser-core@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- 9f074f8: feat: `@stone-js/react-native-adapter`, so a domain runs on a phone

  The Integration dimension for a native mobile application. It captures what a phone can ask
  of an application (the URL it was launched with, deep links delivered while it runs,
  navigation from inside the app), turns each one into an `IncomingEvent`, and runs the render
  effect the view layer deferred. The domain is untouched: a handler answering `/tasks/:id`
  behind an HTTP adapter answers the same route when a notification opens `myapp://tasks/42`,
  and nothing in it knows the difference.

  It is the native counterpart of `BrowserAdapter`, with a `NavigationSource` where the browser
  has `window`, and it produces the same `IncomingBrowserEvent`, so pages and middleware move
  between web and native untouched.

  **Navigation closes a loop rather than hardcoding one.** The browser pushes a History entry
  and dispatches an event, which the adapter hears and answers. A phone has no History API, so
  the adapter owns a source that plays both parts: it wires `stone.router.navigator` during the
  build phase to push into the very source it listens to. `router.navigate('/tasks')` from a
  screen therefore re-enters the kernel exactly like a deep link, and pages calling `navigate`
  need no native-specific code. Both halves are the same object, which is why that wiring
  happens once, before any event, and not at runtime.

  **Deep links are the platform's, but the module is not imported.** `Linking` is resolved
  through a `LinkingResolver` that imports `react-native` lazily and returns nothing when it is
  absent. That is what makes the whole chain, adapter and kernel included, run under a plain
  Node test runner, and why a server-side suite that pulls this package in transitively still
  works.

  `react-native` is deliberately **not** a peer dependency either. Nothing here imports it
  statically, and any application that could satisfy such a peer is a React Native application,
  where it is already a direct dependency: the declaration would inform nobody, while pulling
  the entire Metro toolchain into the install of every workspace that merely builds against this
  package. Metro still needs a literal specifier to bundle the real module on a device, so the
  lookup keeps one and a local ambient declaration keeps the compiler satisfied when the package
  is absent, which in this repository is always.

  Enabled the two usual ways: `@ReactNative()` or `reactNativeAdapterBlueprint` on the
  manifest. Zero configuration by default: in-app paths resolve against `stone://app` (settable
  under `stone.reactNative.baseUrl`, so links and in-app navigation share an origin), and
  cookies are kept in memory since there is no document.

  **`AdapterConfig.variant` is no longer a closed union.** It was `'server' | 'browser' |
'console'`, so a platform outside that list could not name its own category without a core
  release: platform vocabulary held in the platform-agnostic core, which is the thing the
  architecture forbids. It is now `AdapterVariant`, which keeps the known values for completion
  (and adds `'native'`) while accepting any string. Nothing in the framework branches on it,
  which is what makes widening it safe; `platform` remains the value to match on.

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
  - @stone-js/router@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/browser-core@0.8.10
  - @stone-js/config@0.8.10

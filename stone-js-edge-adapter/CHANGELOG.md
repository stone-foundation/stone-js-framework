# @stone-js/edge-adapter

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

- Updated dependencies [800d94a]
- Updated dependencies [91cfdeb]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [541a050]
- Updated dependencies [84eec7c]
- Updated dependencies [73fd240]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/fetch-adapter@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/fetch-adapter@0.8.20
- @stone-js/core@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/fetch-adapter@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/fetch-adapter@0.8.18
  - @stone-js/core@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/fetch-adapter@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/fetch-adapter@0.8.16
- @stone-js/core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/fetch-adapter@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/fetch-adapter@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/fetch-adapter@0.8.13
- @stone-js/core@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/fetch-adapter@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/fetch-adapter@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/fetch-adapter@0.8.10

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
  - @stone-js/core@0.8.9
  - @stone-js/fetch-adapter@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/fetch-adapter@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/fetch-adapter@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/fetch-adapter@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/fetch-adapter@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/fetch-adapter@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/fetch-adapter@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/fetch-adapter@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/fetch-adapter@0.8.1

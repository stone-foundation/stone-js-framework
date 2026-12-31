# @stone-js/store

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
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

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- 3276c9b: feat: a feature's store can be a class, declared like everything else

  A store used to be a data definition only: `{ name, state }`, no behaviour. A feature usually wants more. The `competition` module has its client, its service and its store, and the store's actions call the client, which a data object cannot express.

  So a store now takes the three forms the framework accepts everywhere else:

  ```ts
  // Declarative: the container builds it, its constructor is auto-wired.
  @FeatureStore('competition')
  export class CompetitionStore extends StateStore<CompetitionState> {
    constructor ({ competitionClient }) { super({ list: [] }); this.client = competitionClient }
    async load () { this.setState({ list: await this.client.list() }) }
  }

  // Imperative: the same class, or a factory with the container in hand.
  defineStore(CompetitionStore, { name: 'competition' })
  defineStore((container) => StateStore.create({ ... }), { name: 'live', isFactory: true })
  ```

  Everything a data store gets, the other forms get too: resolved under `store.<name>`, hydrated from the snapshot before the first render, per-request on the server by default. `@FeatureStore` carries the module blueprint with it, so declaring a store is the whole setup, and `defineStore` declares exactly what the decorator declares: neither paradigm can do what the other cannot. The data form is untouched.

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

- c161c45: feat: `@stone-js/store`, a view-engine-agnostic universal store with SSR hydration

  Application state written once, read by any view engine. The core knows nothing of React, Vue, Svelte, the DOM or Node, so the same state layer runs during server rendering, in the browser and in React Native unchanged. That is the continuum applied to state rather than to requests.

  ```ts
  @Store({
    stores: [
      defineStore({ name: "tasks", state: { items: [], filter: "all" } }),
    ],
  })
  @StoneApp({ name: "my-app" })
  export class Application {}
  ```

  Every store is registered as `store.<name>`, so a component reaches it with `useContainer()` and a service takes it through its constructor. Enabled by its decorator or by `storeBlueprint` on the manifest, like every module here.

  **Hydration is not glue.** Stone.js already ships a keyed, XSS-safe snapshot channel (`@stone-js/use-view` owns the serializer, the view layer registers it in the container). A store reads its state out of it **at registration**, before the first render. Hydrating in an effect afterwards is what produces the flash of empty state every hand-rolled SSR integration suffers from, and it is the one thing no third-party store can do: it cannot write into a snapshot it does not know about. This module still imports no view layer, reading the snapshot duck-typed through the container, so a Vue or Svelte layer registering the same binding gets hydration for free.

  **Request isolation is the default.** `perRequest` defaults to `true`. A store held as a process-wide singleton leaks one visitor's state into the next visitor's page during server rendering, and nothing in development reveals it because there is only ever one request at a time. Pass `perRequest: false` for state that is genuinely process-wide.

  **Derived state compares before notifying.** `watch(selector, listener, equals?)` tells no one when the selected value did not change, and the default is reference equality with the trap documented rather than left as folklore: a selector building a fresh object is never equal to itself, so a naive subscription re-renders forever.

  The state is cloned in and out, so a caller cannot mutate the store through the object it passed in, and `reset` returns to the original rather than to whatever the state became. A snapshot is merged over the initial state, so one written before a key existed still hydrates into something usable.

  The service class is `StateStore`, leaving the bare `Store` name to the activation decorator, the same rule that gives `CacheManager`, `RealtimeManager` and `I18nManager` their suffixes.

- 97a6730: Clear the quality findings this cycle's work raised.

  Two are worth naming because they were real, not stylistic. An authorization failure built its message
  with `String(subject)`, so refusing a class or an instance said `Not allowed to read [object Object]`
  — an error that names nothing. And two regular expressions could be made super-linear by their own
  input: a trailing-slash strip in the test-module scan, and the declaration-rewriting pattern in the
  shared build, both rewritten so no input can force them to backtrack.

  The rest is shape: the SSG segment parser split into three named readers instead of one function
  holding every case, a nested ternary unfolded in the OpenAPI plugin, a duplicated directory walk
  shared in the build config, an escaped pattern read as `String.raw`, and a rejection path turned into
  a single exit so the error is raised where its message lives.

  `CORSHeadersMiddleware` and `MetaCORSHeadersMiddleware` are **removed**. They were deprecated with a
  documented replacement (`@Cors()` or `corsBlueprint`, the two ways a module is enabled), nothing in
  the framework used them, and a deprecated third activation path is worth deleting rather than keeping
  around to trip over.

- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9

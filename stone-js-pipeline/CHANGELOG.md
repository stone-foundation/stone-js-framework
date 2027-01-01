# Change Log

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

- 0bd2ce5: refactor(api): a name exported by a Stone.js package means one thing in the whole monorepo

  Ten names were exported by two or three packages with different meanings, or described something with the name of something else. Each now says what it is.

  - `@stone-js/openapi`: `HttpMethod` (lowercase `'get' | 'post' | ...`, the OpenAPI spelling) is `OpenApiHttpMethod`. `openapiCliPlugin` and `OpenapiCliPluginOptions` are `openApiCliPlugin` and `OpenApiCliPluginOptions`.
  - `@stone-js/browser-core`: `HttpMethod` (only `'GET'`) is `BrowserHttpMethod`, and `IRoute` is `IBrowserRoute`.
  - `@stone-js/http-core`: `IRoute` is `IHttpRoute`.
  - `@stone-js/pipeline`: `HookName` is `PipelineHookName`, and `defineMiddleware`, which wraps a pipe and shares its name with the core function that registers a middleware on the kernel, is `definePipe`.
  - `@stone-js/mcp-dev`: `CommandOptions` is `McpDevCommandOptions`.
  - `@stone-js/authz`: the class re-exported from CASL as `ForbiddenError` is `AbilityForbiddenError`. `@stone-js/http-core` has its own `ForbiddenError`; both answer 403, and the test says so.
  - `@stone-js/cache`: `StoreConfig` is `CacheStoreConfig`. `@stone-js/event-bus`: `ConnectionOptions`, `ConnectionFactory` and `ConnectionThunk` are `EventBusConnectionOptions`, `EventBusConnectionFactory` and `EventBusConnectionThunk`. `@stone-js/realtime`: `ConnectionOptions` is `RealtimeConnectionOptions`.

  `HttpMethod` of `@stone-js/router` and of `@stone-js/http-core` stay, as two declarations of the same union: the router runs in a browser and cannot depend on `http-core`. A type test in `@stone-js/use-react-core` fails if they ever disagree.

  ### Breaking

  - Before: `HttpMethod` from `@stone-js/openapi`. After: `OpenApiHttpMethod`.
  - Before: `openapiCliPlugin`, `OpenapiCliPluginOptions` from `@stone-js/openapi/cli`. After: `openApiCliPlugin`, `OpenApiCliPluginOptions`.
  - Before: `HttpMethod`, `IRoute` from `@stone-js/browser-core`. After: `BrowserHttpMethod`, `IBrowserRoute`.
  - Before: `IRoute` from `@stone-js/http-core`. After: `IHttpRoute`.
  - Before: `HookName`, `defineMiddleware` from `@stone-js/pipeline`. After: `PipelineHookName`, `definePipe`.
  - Before: `CommandOptions` from `@stone-js/mcp-dev`. After: `McpDevCommandOptions`.
  - Before: `ForbiddenError` from `@stone-js/authz` (CASL's class). After: `AbilityForbiddenError`.
  - Before: `StoreConfig` from `@stone-js/cache`. After: `CacheStoreConfig`.
  - Before: `ConnectionOptions`, `ConnectionFactory`, `ConnectionThunk` from `@stone-js/event-bus`. After: `EventBusConnectionOptions`, `EventBusConnectionFactory`, `EventBusConnectionThunk`.
  - Before: `ConnectionOptions` from `@stone-js/realtime`. After: `RealtimeConnectionOptions`.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

## 0.8.20

## 0.8.19

### Patch Changes

- 859d6ed: fix(pipeline): a class handed over without a marker is a class

  `PipeType` names `PipeClass` as one of the four shapes a pipe may take, and `defineMiddleware(SomeClass)` adds no marker. Yet an unmarked class was treated as a function and **called**:

  ```
  TypeError: Class constructor BareMiddleware cannot be invoked without 'new'
  ```

  Thrown from the pipeline at the first request, on something the type accepted and this module's own helper produced. Reported by a pilot as SJ-46, reproduced on the published 0.8.18.

  A class is recognised now, with or without `isClass: true`: a class's `prototype` is non-writable, a function's is writable, an arrow has none.

  **That survives transpilation to ES5, which is the case that matters.** A browser build compiles an application with `@babel/preset-env` against that application's own `browserslist`, so a class written in user code can reach the runtime as a function. Babel lowers it through `_createClass`, which ends with `Object.defineProperty(e, 'prototype', { writable: false })` precisely to preserve class semantics. Measured against a real ES5 build targeting `ie 11`: a class with its method on the prototype and a class with its method as an instance field are both recognised, a plain function and an arrow function are not, and the lowered class throws `TypeError: Cannot call a class as a function`, which is this defect wearing a different message. A test pins the lowered shape.

  An explicit `isFactory` or `isAlias` still outranks the inferred class, because what someone wrote beats what the runtime can guess, and `isClass: true` keeps working for anything neither of us foresaw.

  Five tests, two of which fail without the fix, including a bare class carried end to end through a real pipeline.

  One name joins the public surface, `isClassLike`, next to the `isConstructor` and `isFunction` this package already exports: telling a class from a function is the question this fix turned out to be about, and an application writing its own resolver asks it too.

## 0.8.18

## 0.8.17

## 0.8.16

## 0.8.15

## 0.8.14

## 0.8.13

## 0.8.12

## 0.8.11

## 0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3

## 0.8.2

## 0.8.1

All notable changes to the "Stone.js pipeline" extension will be documented in this file.

## Unreleased

## [0.1.3](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.1.2...v0.1.3) (2025-07-01)

### Bug Fixes

- fix type issues by updating type annotations and refactoring parts of the pipe handling logic ([#25](https://github.com/stone-foundation/stone-js-pipeline/issues/25)) ([97865f6](https://github.com/stone-foundation/stone-js-pipeline/commit/97865f667f34e282f4d3b7ab78156970907a2878))

## [0.1.2](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.1.1...v0.1.2) (2025-07-01)

### Bug Fixes

- Add the 'isAlias' flag to clarify pipe handling by marking alias types explicitly ([#23](https://github.com/stone-foundation/stone-js-pipeline/issues/23)) ([2c0f031](https://github.com/stone-foundation/stone-js-pipeline/commit/2c0f0311fa2ae7b27eb8050c51a19ace8559a4bf))

## [0.1.1](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.1.0...v0.1.1) (2025-06-12)

### Miscellaneous Chores

- migrate to stone-foundation, integrate sonar cloud and add security policy ([#17](https://github.com/stone-foundation/stone-js-pipeline/issues/17)) ([ec2f372](https://github.com/stone-foundation/stone-js-pipeline/commit/ec2f372a1ddb763d00bb1e6fb4ac77f2debf7b19))

## [0.1.0](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.46...v0.1.0) (2025-05-11)

### Features

- transform pipe to meta pipe and change the license to MIT ([14ede7d](https://github.com/stone-foundation/stone-js-pipeline/commit/14ede7d9eb488ff17b0c37637fda06e0296e7b4c))

## [0.0.46](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.45...v0.0.46) (2024-11-25)

### Miscellaneous Chores

- add custom pipeline error ([f7cff0e](https://github.com/stone-foundation/stone-js-pipeline/commit/f7cff0ea73c3c5bcb048516c676c2bed51eb4e9d))

## [0.0.45](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.44...v0.0.45) (2024-11-22)

### Miscellaneous Chores

- allow to return undefined ([5c1b6a7](https://github.com/stone-foundation/stone-js-pipeline/commit/5c1b6a7daaef488c81e5614b0853b63dc2e8a711))

## [0.0.44](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.43...v0.0.44) (2024-11-18)

### Features

- replace container by resolver in order to remove the coupling with the container ([a70b996](https://github.com/stone-foundation/stone-js-pipeline/commit/a70b9963317d0ff6de7a5a4f494d580fbcb4138f))

## [0.0.43](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.42...v0.0.43) (2024-11-16)

### Bug Fixes

- import real container from service container and refactor executePipe ([ad92185](https://github.com/stone-foundation/stone-js-pipeline/commit/ad92185fdaad6aa31050eec920120bbf8fd1ebfa))

## [0.0.42](https://github.com/stone-foundation/stone-js-pipeline/compare/v0.0.41...v0.0.42) (2024-11-15)

### Miscellaneous Chores

- replace jest by vitest and add rollup plugin to bundle types ([b0a246c](https://github.com/stone-foundation/stone-js-pipeline/commit/b0a246c11bdc5a5381bf0262978ad8f82d19d2b9))

## 0.0.41 (2024-11-11)

### Features

- implement Pipeline ([35622cc](https://github.com/stone-foundation/stone-js-pipeline/commit/35622cc67786f7e55da6b1f6694dfa52441eba4f))

# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 2680434: refactor(adapters): `*AdapterAdapterConfig` is `*AdapterEntryConfig`, and the API Gateway WebSocket adapter is `AwsApiGatewayWs*`

  Seventeen adapters exported an interface whose name repeated a word (`NodeHttpAdapterAdapterConfig`): it described one entry of `stone.adapters`, so it is now named for that. The WebSocket adapter for API Gateway is the only AWS adapter without the `Aws` prefix; it now has it, like `AwsLambdaAdapter` and `AwsLambdaHttpAdapter`.

  The WebSocket route-key constants `CONNECT`, `DISCONNECT` and `MESSAGE` were exported from the package with names too generic to say where they come from; they are prefixed.

  ### Breaking

  - Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
  - Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
  - Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 802fb77: fix(aws-lambda-adapter): a failed invocation fails, and what the handler returns reaches Lambda

  Two defects made a function on the generic Lambda adapter lie to the platform.

  **A handler that threw was reported as a success.** The adapter was meant to reject the invocation so that Lambda retries it, but the core catches what an event handler throws and turns it into a response before the adapter's own rethrow is reached. The invocation resolved with `{ statusCode: 500 }`, which Lambda counts as a success: an SQS message was deleted, an asynchronous invocation was not retried, and the dead-letter queue and the `onFailure` destination never saw the failure. The adapter now handles the error as it always did (hooks, error handlers, logging, `onTerminate`) and then rejects with the original error, for a handler that throws and for a failure before the handler runs alike.

  **What the handler returned never reached Lambda.** The response of the adapter was always empty, so a queue consumer that answered `{ batchItemFailures: [...] }` told SQS nothing, and a function invoked directly returned `{}`. When the handler returns a plain object, its properties are now the Lambda response. A handler that returns nothing still answers with an empty response, and a value that is not a plain object (a string, a number, an array) is still not forwarded.

  What changes for an application:

  - A handler that throws now fails the invocation. An application that relied on the swallowed error, for instance one that reports its own failures through `batchItemFailures`, sets `rethrowOnError: false` and keeps the previous behavior: `@AwsLambda({ rethrowOnError: false })`, or `blueprint.set('stone.adapter.rethrowOnError', false)` in an `afterConfigure` hook. The option is part of the adapter configuration, so it is `stone.adapter.rethrowOnError`, not a key under another `stone`. It is now typed on `AwsLambdaAdapterAdapterConfig` and documented in the README.
  - An application behind API Gateway or a function URL through this generic adapter, rather than `@stone-js/aws-lambda-http-adapter`, now gets Lambda's own error response for a failed invocation instead of the adapter's `{ statusCode: 500 }` body. Use the HTTP adapter for HTTP traffic.

  The new tests run a real application on the real adapter and kernel with real SQS events and compare what the Lambda runtime receives: a rejection or a value. Every snippet of the README is exercised by a test too.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- @stone-js/core@0.8.20
- @stone-js/config@0.8.20
- @stone-js/env@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/config@0.8.19
  - @stone-js/env@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/env@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/config@0.8.17
  - @stone-js/env@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/core@0.8.16
- @stone-js/config@0.8.16
- @stone-js/env@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/env@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/config@0.8.14
  - @stone-js/env@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/env@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/config@0.8.12
  - @stone-js/env@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/config@0.8.11
  - @stone-js/env@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/config@0.8.10
  - @stone-js/env@0.8.10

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

- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [a24b0c3]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/env@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/env@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/env@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/env@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/env@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/env@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/env@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/config@0.8.2
  - @stone-js/env@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/config@0.8.1
  - @stone-js/env@0.8.1

All notable changes to the "Stone.js AWS Lambda Adapter" extension will be documented in this file.

## Unreleased

## [0.1.1](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/compare/v0.1.0...v0.1.1) (2026-06-15)

### Miscellaneous Chores

- update Stone.js core deps ([#50](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/issues/50)) ([94c50d8](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/commit/94c50d836ad9f679aea270aed9ff76834c891b05))

## [0.1.0](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/compare/v0.0.22...v0.1.0) (2025-06-14)

### Features

- major internal restructuring and cleanup ([#40](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/issues/40)) ([d4d4c63](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/commit/d4d4c63dc28cce33136ceaeb9c16d23edbfab443))

## [0.0.22](https://github.com/stonemjs/aws-lambda-adapter/compare/v0.0.2...v0.0.22) (2025-01-06)

### Features

- implement error handler and update lifecycle hooks ([b2e29f5](https://github.com/stonemjs/aws-lambda-adapter/commit/b2e29f567ac56717023f9597000ee3f0d0278093))

## 0.0.2 (2024-12-08)

### Features

- implement aws adapters ([8695eb2](https://github.com/stone-foundation/stone-js-aws-lambda-adapter/commit/8695eb2c7960769d56015943ac0839e787f176d2))

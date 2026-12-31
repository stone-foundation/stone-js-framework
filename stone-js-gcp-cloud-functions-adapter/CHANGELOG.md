# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 2b6696d: fix(azure-functions-adapter, gcp-cloud-functions-adapter, tencent-scf-adapter, alibaba-fc-adapter): a failed invocation fails, and what the handler returns reaches the platform

  The four generic FaaS adapters shared two defects with the generic AWS Lambda adapter, and a test per adapter now shows each of them.

  **A handler that threw was reported as a success.** Each adapter was meant to reject the invocation so that the platform applies its retry and dead-letter policy, but the core catches what an event handler throws and turns it into a response before the adapter's own rethrow is reached. The invocation resolved with `{ statusCode: 500 }`, which the platform counts as a success: the message or event was acknowledged, and nothing was retried or dead-lettered. Each adapter now handles the error as it always did (hooks, error handlers, logging, `onTerminate`) and then rejects with the original error, for a handler that throws and for a failure before the handler runs alike.

  **What the handler returned never reached the platform** (Azure Functions, Tencent SCF and Alibaba FC). The response of the adapter was always empty, so an Azure function whose output binding takes the return value, and a function invoked directly on SCF or FC, got `{}`. When the handler returns a plain object, its properties are now the response. A handler that returns nothing still answers with an empty response, and a value that is not a plain object (a string, a number, an array) is still not forwarded. GCP Cloud Functions is not changed on this point: the Functions Framework does not use the return value of an event trigger, and forwarding it would only put the handler's data in a response body nobody reads.

  What changes for an application:

  - A handler that throws now fails the invocation. An application that relied on the swallowed error sets `rethrowOnError: false` and keeps the previous behavior: `@AzureFunctions({ rethrowOnError: false })` (or `@GcpCloudFunctions`, `@TencentScf`, `@AlibabaFc`), or `blueprint.set('stone.adapter.rethrowOnError', false)` in an `afterConfigure` hook. The option is part of the adapter configuration, so it is `stone.adapter.rethrowOnError`, not a key under another `stone`. It is now typed on each `<Platform>AdapterAdapterConfig` and documented in each README, whose "Failures and retries" section named the option without saying where it goes.
  - A function that returns an object on Azure Functions, Tencent SCF or Alibaba FC now gets it back from the platform.

  The new tests run a real application on the real adapter and kernel with events shaped like the platform's own (a Queue Storage message, a Pub/Sub CloudEvent, a Timer trigger) and compare what the platform would receive: a rejection or a value. Every snippet added to a README is exercised by a test too.

- b87a7aa: docs(azure-functions-adapter, gcp-cloud-functions-adapter, tencent-scf-adapter, alibaba-fc-adapter): the README "Usage" snippets now run, and the metadata statement says what is true

  The "Usage" section of the four READMEs showed an application with no main event handler: a decorated class without a `handle` method, and `defineStoneApp({ name }, [blueprint])` without a handler function. Running either one throws `SetupError: No main event handler found`, so the first thing a reader copied did not start. Both forms now carry a handler (a `handle` method, a function), and the entry snippet builds the app the way the framework does, with `stoneApp({ modules: [Application] }).run()`, where it used to call `.run()` on `stoneApp` itself. On Tencent SCF and Alibaba FC the entry no longer writes `exports.x = await ...`, which is invalid in both module systems: the package is an ES module, so the entry is `export const main_handler = await ...` (SCF) or `export const handler = await ...` (FC).

  The Introduction said the trigger payload "is exposed on the event metadata". That holds when the payload is an object: its properties are the metadata, and `event.get('order')` reads them. It does not hold when the payload is a string or a `Buffer`: the metadata stays `{}`. This is the usual case on Alibaba FC, which hands a Node.js event function its payload as a `Buffer`, and on Azure for a text message or a blob. The READMEs now say so, and where to read the payload instead: `event.source.rawEvent` (and `event.source.rawContext` for the invocation context). The GCP statement, which concerns a CloudEvent (always an object), was already true and is unchanged.

  Nothing in the code changes. Each snippet is now exercised by a test that builds the application as the snippet builds it, on the real adapter and kernel with events shaped like the platform's own.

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

- 7373abf: fix(gcp-cloud-functions-adapter): the handler `run()` returns is no longer taken for a callback-style function

  The handler `run()` returns declared two parameters, `(rawEvent, executionContext)`. The Functions Framework reads the number of declared parameters to decide how it waits for a function: a function registered with `functions.cloudEvent(...)` that declares more than one is a callback-style function. The framework then passes it a callback as the second argument and sends the HTTP response only when that callback is called, which Stone never does. So `functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())`, the line the README teaches, ran the handler and then never answered: the platform saw an invocation that did not end, and retried it or timed out, on every event.

  The handler now declares one parameter, the event, and reads the optional second argument (the context a 1st-gen background function `(data, context)` receives) from the rest of its arguments. It is taken for a promise-style function and answers, and it still hands the application the invocation context when the platform passes one. Nothing changes for the user: the registration line is the same, and the exported types are unchanged.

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

All notable changes to the "Stone.js GCP Cloud Functions Adapter" will be documented in this file.

## Unreleased

# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 9a6cf27: fix(adapters): each platform adapter now behaves on its platform as the Node adapter does

  Ten defects found by running real requests through every adapter, each fixed with a behavioural test that fails on the previous code.

  **Fetch adapter, 204 and 304 answered 500.** `new Response(body, { status: 204 })` throws for any body, and the adapter always passed one (an empty string). Every `DELETE` that answered `204` and every conditional `GET` that answered `304` became a `500`. A `204`, `205` or `304` now carries no body.

  **`BinaryFileResponse` answered an empty 200 on Fetch, Azure and Alibaba.** Their response middleware serialized the response object (`JSON.stringify`), so the file was never read. They now send the file: as a stream on Fetch and Azure, and as a `Buffer` on Alibaba, whose `send` takes bytes only.

  **`RawHttpResponseOptions.stream` could not be reached.** A handler that returned a Node `Readable` or a Web `ReadableStream` had it serialized to JSON. A stream is now sent as it is produced on Node, GCP and Fetch: `application/octet-stream` unless the handler set a type, no `Content-Length` or `ETag`, the source released when the client goes away, and a failure in the middle cuts the connection (the status line is already sent) instead of writing a second response. Platforms that cannot stream (AWS Lambda, Tencent SCF, Alibaba FC `send`) are unchanged.

  **Node, a failing or hanging `onStop` hook blocked SIGTERM.** The grace period only started after the hooks. It now starts first, so the process exits after `shutdownGracePeriod` whatever a hook does; a hook that throws is logged and the following hooks still run; a second signal during the shutdown is ignored.

  **AWS Lambda and Tencent SCF, repeated request headers were truncated.** With API Gateway v1 or an ALB, `multiValueHeaders` carries every value and `headers` only the last one, so two `Cookie` entries or a repeated header lost all but one. Both are read now (cookies joined with `; `, other headers with `, `). Writing several `Set-Cookie` already worked and is covered by a test.

  **AWS Lambda and Tencent SCF, a multipart body with no parser answered 200 with `{}`.** The upload vanished without a word. It is now a `415` whose log line names `MetaFilesEventMiddleware` and `stone.http.files.upload.limits`; the 413 for a body beyond `stone.http.body.limit` now also logs the info line that says which key to raise. Both error handlers answer an error that is flagged `expose` with its message, as the Node adapter does.

  **Node CLI adapter, `--version` printed `0.8.0`.** The default was a number written in the adapter. It is now the `version` of the nearest `package.json` above the entry script (symlinks are followed), or `unknown`. `stone.adapter.version` still wins.

  **Edge adapter, a start-up that failed was cached forever.** `serveFetch` kept the rejected boot promise, so one failed cold start made every later request fail until the instance was recycled. A failed boot is forgotten and the next request boots again; a successful boot is still kept and concurrent requests share it.

  **Fetch, Azure and Alibaba ignored `stone.http.body.limit`.** A 5 MB JSON was accepted and buffered. They now apply the key and its default (`100kb`) as the other HTTP adapters do: `413` before the handler runs, by `content-length` without reading, or as soon as the chunks read exceed the limit. A value that is not a size is an error rather than "no limit".

  `@stone-js/http-core` adds `StreamContent` and `isStreamContent` (stream detection shared by the response and the adapters), `webResponseBody` (the Web response body, for Fetch and Azure), `BodyLimitError` and `resolveBodyLimit` (the body limit), and `readRawBody` / `normalizeWebRequest` take an optional limit.

- 2680434: refactor(adapters): `*AdapterAdapterConfig` is `*AdapterEntryConfig`, and the API Gateway WebSocket adapter is `AwsApiGatewayWs*`

  Seventeen adapters exported an interface whose name repeated a word (`NodeHttpAdapterAdapterConfig`): it described one entry of `stone.adapters`, so it is now named for that. The WebSocket adapter for API Gateway is the only AWS adapter without the `Aws` prefix; it now has it, like `AwsLambdaAdapter` and `AwsLambdaHttpAdapter`.

  The WebSocket route-key constants `CONNECT`, `DISCONNECT` and `MESSAGE` were exported from the package with names too generic to say where they come from; they are prefixed.

  ### Breaking

  - Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
  - Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
  - Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).

- ea807fa: refactor(api): three internals leave the public barrel

  `internalUseReactBlueprint`, `internalUseReactNativeBlueprint` and `STONE_BRAND_COLOR` were exported from the package index although nothing outside the package may rely on them: the first two assemble the package's own blueprint, the third is the CLI banner's colour. They are no longer reachable from the package entry point.

  ### Breaking

  - Before: `import { internalUseReactBlueprint } from '@stone-js/use-react'`. After: not exported. Merge `useReactBlueprint`, or declare the options you need.
  - Before: `import { internalUseReactNativeBlueprint } from '@stone-js/use-react-native'`. After: not exported. Merge `useReactNativeBlueprint`.
  - Before: `import { STONE_BRAND_COLOR } from '@stone-js/node-cli-adapter'`. After: not exported.

- 2680434: refactor(node-cli-adapter): the console adapter is `NodeConsole*` everywhere, not half `NodeCli*`

  The package already carried `NODE_CONSOLE_PLATFORM`, `NodeConsoleAdapterAdapterConfig` and the `@NodeConsole` decorator, next to ten identifiers that still said `NodeCli`. One adapter now has one name.

  `NodeConsoleAdapterError.name` is the key an adapter error handler is registered under (`stone.adapter.errorHandlers.<name>`), so the rename changes that key too. The README says so, and a test registers a handler under the new key.

  ### Breaking

  - Before: `NodeCliAdapter`. After: `NodeConsoleAdapter`.
  - Before: `NodeCliAdapterError`, whose `name` was `'NodeCliAdapterError'`. After: `NodeConsoleAdapterError`, whose `name` is `'NodeConsoleAdapterError'`. An error handler registered under the old key (`errorHandlers: { NodeCliAdapterError: ... }`) must use the new one.
  - Before: `NodeCliErrorHandler`, `NodeCliErrorHandlerOptions`. After: `NodeConsoleErrorHandler`, `NodeConsoleErrorHandlerOptions`.
  - Before: `NodeCliAdapterContext`, `NodeCliEvent`, `NodeCliExecutionContext`, `NodeCliAdapterResponseBuilder`. After: `NodeConsoleAdapterContext`, `NodeConsoleEvent`, `NodeConsoleExecutionContext`, `NodeConsoleAdapterResponseBuilder`.
  - Before: `nodeCliAdapterResolver`, `SetNodeCliResponseResolverMiddleware`. After: `nodeConsoleAdapterResolver`, `SetNodeConsoleResponseResolverMiddleware`.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- bb70f6c: fix(mcp-dev): `stone mcp` keeps standard output for the protocol, and serves tools declared with a Zod schema

  `stone mcp` is an MCP server over stdio: a client reads its standard output line by line and parses each line as JSON-RPC. Two things stood in the way.

  **The banner.** The CLI prints its signature banner on stdout before every command, and `stone mcp` was no exception. A client that spawned it read a block of logo and wordmark text (239 bytes) before the first message, which is a parse error in the best case and a server given up on in the worst. `--quiet` did not help: it silences the stderr log, not the banner.

  A command can now declare that it reserves standard output, with `reservesStdout: true` in its command options (an optional field, `false` by default). The CLI's banner hook reads that declaration, so the CLI does not need to know which command serves a protocol or which package brings it. `stone mcp` declares it, and prints nothing but JSON-RPC on stdout, under its alias `m` and with or without `--quiet`. Every other command still prints the banner, once. Third-party commands that speak a protocol on stdout can use the same declaration.

  **The configuration merge.** `stone.config.mjs` is merged into the builder defaults, and the merge rebuilt every object it met as a plain copy of its own properties. An instance of a class came out of it as a plain object: its data, without its prototype. A Zod schema in a tool's `inputSchema` (`mcpDev.tools`) therefore reached the MCP SDK as "an unrecognized object", and `stone mcp` refused to start with `inputSchema must be a Zod schema or raw shape`. The merge now rebuilds plain objects and arrays only, as before (objects merge recursively, arrays concatenate), and hands everything else over as it is. A schema, a validator or a client declared in `stone.config.mjs` reaches the code that reads it unchanged.

  The new tests run the shipped CLI in a real project directory: they send `initialize`, `tools/list` and `tools/call` to `stone mcp` over stdin, check that every byte on stdout is a JSON-RPC message, and call a tool declared with a Zod schema in `stone.config.mjs`. They need the built packages (`pnpm run build:ci`, or `pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build`).

- c4a56a8: fix(cli): the scaffolder, the typings check, the Vite export, the browser bundle and the page contract do what they say

  Ten defects found by running the tools on real projects, each now covered by a test that runs the real thing.

  `pnpm dlx @stone-js/create` failed with `spawn stone ENOENT`: it started a `stone` binary looked up on the PATH, and a project that has not been installed has none. It now starts the CLI it depends on. `stone init` also writes the project name in `package.json` (a scoped name as typed, any other as the directory name made valid for npm) instead of leaving the id of the starter.

  `stone typings` failed under pnpm, which writes `.bin/tsc` as a shell script that Node cannot run. The compiler is now found as `typescript/bin/tsc`, in the project and else in the CLI, and a missing one says how to install it. `stone export vite` failed with ENOENT because the file it copies was never built; it is now shipped as `vite.config.js` in the package.

  `StoneClient`, `StonePage` and `StoneServer` were `undefined` at runtime in the built `@stone-js/use-react-core`, because its build skipped `.tsx` files. `react-dom/server` was loaded by every browser page: it is now imported where the server renders, and the default Vite config keeps it out of the `vendor` chunk. On the SPA lab app the code loaded at start drops from 566,711 to 360,711 bytes (172,391 to 109,277 gzipped). `getServerContent` is now asynchronous, which only matters to code that calls it directly.

  `stone build -r ssg` found the routes of the pages only when the views were lazy; it now reads them in both modes. `@Page('/path', { headers })` had no effect and is now applied to the response, before the handler runs, so a header the handler returns still wins. A handler that returns `{ data, total }` hands the page only `data`, which is the documented contract for `@PageStatus`, but nothing said so: in development a warning now names the keys that are left out. A function used as a head value was written with its source code: it is now left out, with a warning in development. The comment of `runServerLoader` said it never throws; on the client it does, and the comment now says so.

  `stone deploy --help` printed the help of the CLI, because yargs answered it before the command reached the application's own console: a task the program does not know is now handed to its wildcard command with its flags. A command declared without an alias answered any event that carried no task, ahead of the wildcard command, because `undefined === undefined`; an event with no task now matches nothing.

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

- @stone-js/core@0.8.16
- @stone-js/config@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15

## 0.8.14

### Patch Changes

- ed1bdb8: fix: an extension point can say which event it reads, and telemetry answers the probe

  **SJ-44, and its family.** `IPolicy.authorize` was a function-typed property with no type parameter, so narrowing it in an implementation was rejected (`TS2416`) and an application had to drop its `implements` clause. Swept every interface an application implements: `IPolicy` and `IAuthorizer` were exposed, `ICommandHandler.match` ignored the event type its own interface already carried, and the page interfaces were safe (their contexts are `any`). All now carry the type they read:

  ```ts
  class PostPolicy implements IPolicy<IncomingHttpEvent> {
    authorize(event: IncomingHttpEvent): boolean {
      return event.getUser<Actor>() !== undefined;
    }
  }
  ```

  A type-level check runs with the authz tests, and removing the parameter now fails the package build.

  **SJ-30.** The API explorer printed the path the spec route was _declared_ with, so behind a router prefix the page asked for `/openapi.json` and got a 404, while writing the prefix into `specPath` made the router apply its own on top (`/v1/v1/openapi.json`). The explorer asks the router for the URL of the named route now. `swaggerUi.specUrl` states it outright for a document hosted elsewhere.

  **A health probe, in `@stone-js/telemetry`.** Telemetry is what you read after the fact; a probe is the question asked in the moment by something that cannot read. Enabling telemetry publishes `/health`: `200` to route traffic here, `503` to stop, and a body naming which dependency said no. Checks are declared like anything else, and resolved through the container so a check can hold the client it is checking:

  ```ts
  @HealthCheck("database")
  export class DatabaseCheck {
    constructor({ db }) {
      this.db = db;
    }
    async check() {
      return await this.db.ping();
    }
  }
  ```

  It never hangs (a check that misses its timeout is a failed check) and never stops at the first failure. `stone.telemetry.health.path` moves it, `false` serves nothing.

  **And the gap the probe found:** a module that stays platform-neutral and returns `OutgoingResponse` had its response handed to the adapter raw, which failed where the adapter writes, with an error about a chunk that names nothing. The kernel translates the agnostic response through the platform's resolver now; a platform subclass still passes through untouched.

  Plus: the i18n boot warning names the cause that actually bites, a configuration replacing the whole `stone.i18n` bucket and dropping what the build injected, and the rule is documented for every plugin-fed bucket.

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

- 617bfc6: feat: `@Auth()`, `@Authz()`, `@Telemetry()` and `@Validation()`, so every module has its two activation paths

  A Stone.js module is enabled in exactly two ways, and every module must expose both: its **decorator** for the declarative API, or its **blueprint** handed to the application manifest for the imperative one. An audit of every package found 27 modules exposing both and four exposing only the blueprint. These are those four.

  ```ts
  @Auth({ secret: getString("JWT_SECRET") })
  @StoneApp({ name: "my-app" })
  export class Application {}

  // or, imperatively
  export const Application = defineStoneApp({ name: "my-app" }, [
    authBlueprint,
  ]);
  ```

  Each decorator clones its blueprint and overrides only its options bucket, the way `@I18n()` and `@Cors()` do: the blueprint stays the single source of truth for what the module declares, so the two paths cannot drift apart, and each decorated application gets its own copy instead of sharing the exported constant.

  **Breaking (pre-1.0), `@stone-js/telemetry`**: the service class `Telemetry` is renamed **`TelemetryManager`**, freeing the bare name for the decorator, exactly as `CacheManager`, `RealtimeManager` and `I18nManager` do. Rollup was already dropping one of the two `Telemetry` exports as a conflicting re-export. Update `Telemetry` to `TelemetryManager` where you import the service; the container aliases `telemetry` and `Telemetry` are unchanged, so `constructor ({ telemetry })` keeps working.

  **The documented activation was also wrong.** Three places taught `blueprint.set(authBlueprint)` from inside a `@Configuration`, which merges a fragment into the store rather than registering a module: the `@stone-js/auth` README, the website Auth page, and the `stateless-auth` blog starter. All three now enable the module on the application and keep the configuration for what it is for. The four READMEs and the Auth, Authorization and Validation pages document both paths; `authz` and `validation` documented no activation at all, and `telemetry` already documented a `@Telemetry()` decorator that did not exist.

  The two remaining blueprints without a decorator are deliberate: `stoneCliBlueprint` is the CLI's own application, and `testAdapterBlueprint` is consumed by `createTestApp()`. Neither is ever declared on an application class.

  **Also fixed, `@stone-js/node-cli-adapter`**: `@NodeConsole()` merged its options **into** the exported `nodeConsoleAdapterBlueprint` and handed that very object to every decorated class, so a second application built alongside the first inherited its options and the constant stayed dirty for the rest of the process. It now clones before merging, as every other adapter decorator already did.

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
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1

All notable changes to the "Stone.js Node Cli Adapter" extension will be documented in this file.

## Unreleased

## [0.2.0](https://github.com/stone-foundation/stone-js-node-cli-adapter/compare/v0.1.0...v0.2.0) (2025-06-16)

### Features

- add browser-safe fallback entry with no-op modules for frontend compatibility ([#41](https://github.com/stone-foundation/stone-js-node-cli-adapter/issues/41)) ([6d3040e](https://github.com/stone-foundation/stone-js-node-cli-adapter/commit/6d3040e36f9971cd50e19a64354fdfc865d34536))

## [0.1.0](https://github.com/stone-foundation/stone-js-node-cli-adapter/compare/v0.0.21...v0.1.0) (2025-06-13)

### Features

- implement error handler and update lifecycle hooks ([4ca37b2](https://github.com/stone-foundation/stone-js-node-cli-adapter/commit/4ca37b2b0c5fee68c5c4db257f745b084b64de79))
- major internal restructuring and cleanup ([#39](https://github.com/stone-foundation/stone-js-node-cli-adapter/issues/39)) ([1828efe](https://github.com/stone-foundation/stone-js-node-cli-adapter/commit/1828efeb9754a95231051030a3437cc1a5b17700))

## [0.0.21](https://github.com/stone-foundation/stone-js-node-cli-adapter/compare/v0.0.2...v0.0.21) (2024-12-07)

### Miscellaneous Chores

- change the way commands are handled ([9cc05f0](https://github.com/stone-foundation/stone-js-node-cli-adapter/commit/9cc05f016f2877068f98d788dc5671f7a043d65c))

## 0.0.2 (2024-12-05)

### Features

- implement node cli adapter ([30743f7](https://github.com/stone-foundation/stone-js-node-cli-adapter/commit/30743f7aaaae46db17826e810be4549d56406b6f))

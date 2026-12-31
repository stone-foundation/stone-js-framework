# Changelog

## 0.8.21

### Patch Changes

- eecc778: docs(alibaba-fc-http-adapter, azure-functions-http-adapter, gcp-cloud-functions-http-adapter, tencent-scf-http-adapter): the README entry snippets now run, and the GCP body statement says where the exact bytes are

  The "Usage" section of the four READMEs ended with an entry snippet that could not run. It called `stoneApp.run()`, but `stoneApp` is a factory function, not an app: the app is built with `stoneApp({ modules: [Application] }).run()`, so a reader who copied the line got a `TypeError`. On Alibaba FC and Tencent SCF the entry also wrote `exports.handler = await ...` and `exports.main_handler = await ...`, which is invalid in both module systems: the packages are ES modules, so the entry is now `export const handler = await ...` (FC) and `export const main_handler = await ...` (SCF). Every entry snippet now carries the imports it needs, and says to pass `App` instead of `Application` with the imperative form.

  The GCP "Request bodies" paragraph said the raw payload stays available on the event metadata. That holds for the text of a JSON, form or text body, but `event.metadata.rawBody` is the payload decoded as UTF-8, so for a binary body it is not the bytes the client sent. The paragraph now says what `event.body` is for each kind of body, and that the exact bytes of a binary body are on `event.body` and on `event.source.rawEvent.rawBody`.

  Nothing in the code changes. Each Usage snippet is now run by a test that reads it from the README of its package, compiles it the way the build does and executes it on the real adapter, router and kernel, so the README and the test cannot drift apart. `@stone-js/router` becomes a development dependency of the four packages for that purpose.

- 84eec7c: fix(http): the status an adapter reads off an error is one rule, in http-core

  Every HTTP adapter's error handler carried its own copy of the statement that turns a failure into a status, and the copies had drifted: the Node HTTP and Google Cloud Functions handlers read only `error.cause.status` while the others also read `error.statusCode`. A rule copied seven times is a fix that has to be made seven times, and one copy is always forgotten.

  The rule now lives once, in `errorStatusCode(error, fallback = 500)` of `@stone-js/http-core`, and the Node HTTP, Google Cloud Functions, AWS Lambda, Tencent SCF, Azure Functions, Alibaba FC and Fetch error handlers all call it. The order is `error.statusCode`, then `error.cause.statusCode`, then `error.cause.status`, then the fallback.

  One answer changes, and only for a claim that was never a status an error can have. The helper believes an integer from 400 to 599 and skips anything else: a `statusCode` of `200` on a failure answered success, and a number outside 100 to 999 made the platform throw from inside the handler that exists to not throw. Such a place is now skipped and the next one is read, so an error that declares `200` and whose cause declares `413` answers 413, and a lone `200` answers 500. A typed error (`BadRequestError`, `HttpError`, an error from a body parser) keeps its status.

- 1a51199: fix(tencent-scf-http-adapter): parse the request body by default, and answer an unreadable or oversized body with 400 and 413

  A POST with a valid JSON body reached the handler of a Tencent SCF HTTP function with `event.body` equal to `{}`. The body middleware was exported by the package but absent from the adapter's default middleware, so the body was dropped without an error anywhere, while the same application received it on the Node HTTP adapter and on the AWS Lambda HTTP adapter (which already include it). Only `event.metadata.rawBody` carried the payload.

  The adapter now includes the body middleware by default, as the Node and Lambda adapters do. JSON becomes the parsed value, `application/x-www-form-urlencoded` a `URLSearchParams`, text a string, and binary (base64 encoded by the gateway) a `Buffer`. A request without a body is unchanged, and a multipart upload is still left alone.

  With the middleware active, a body the client sent that cannot be read was answered `500 Internal Server Error`, which told the client, and every monitor watching for 5xx, that the server had failed. The error the middleware throws carried no status, and the error handler falls back to 500 when it finds none. The adapter now says what the Node HTTP adapter and the Lambda adapter say:

  | The request                                                     | Now                     |
  | --------------------------------------------------------------- | ----------------------- |
  | A JSON body that is not valid JSON                              | `400 Bad Request`       |
  | A body larger than `stone.http.body.limit` (`100kb` by default) | `413 Payload Too Large` |

  In both cases the handler does not run and the failure is logged. The error is still a `TencentScfHttpAdapterError` with the same message, so an error handler registered for it keeps working; it now carries a `statusCode`.

  What changes for an application: `event.body` is now filled for POST, PUT and PATCH requests where it used to be `{}` (an application that read `event.metadata.rawBody` as a workaround keeps working, the property is unchanged), and a client that sends an unreadable or oversized body gets a 4xx. The README documents the body types and both statuses.

- Updated dependencies [800d94a]
- Updated dependencies [e7be925]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [b3675c0]
- Updated dependencies [7798535]
- Updated dependencies [bf98c36]
- Updated dependencies [5370946]
- Updated dependencies [941265e]
- Updated dependencies [253cf8f]
- Updated dependencies [e7b723d]
- Updated dependencies [159507e]
- Updated dependencies [76e57d5]
- Updated dependencies [06c8bca]
- Updated dependencies [763250b]
- Updated dependencies [262a188]
- Updated dependencies [7f4a492]
- Updated dependencies [9aa2f86]
- Updated dependencies [541a050]
- Updated dependencies [84eec7c]
- Updated dependencies [73fd240]
- Updated dependencies [c5e895c]
- Updated dependencies [7e668b2]
- Updated dependencies [f002aaf]
- Updated dependencies [e57d8bb]
- Updated dependencies [2b3cb1b]
- Updated dependencies [06ceeb7]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/http-core@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/env@0.8.21
  - @stone-js/filesystem@0.8.21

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

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/env@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19
  - @stone-js/env@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/env@0.8.18
  - @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/config@0.8.17
  - @stone-js/env@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [2c11b54]
  - @stone-js/http-core@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/env@0.8.16
  - @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/env@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/http-core@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/config@0.8.14
  - @stone-js/env@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/env@0.8.13
  - @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
  - @stone-js/http-core@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12
  - @stone-js/env@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11
  - @stone-js/env@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10
  - @stone-js/env@0.8.10

## 0.8.9

### Patch Changes

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- Updated dependencies [97a6730]
- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [a24b0c3]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/env@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/env@0.8.8
- @stone-js/filesystem@0.8.8
- @stone-js/http-core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/env@0.8.7
- @stone-js/filesystem@0.8.7
- @stone-js/http-core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/env@0.8.6
- @stone-js/filesystem@0.8.6
- @stone-js/http-core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/env@0.8.5
- @stone-js/filesystem@0.8.5
- @stone-js/http-core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/env@0.8.4
- @stone-js/filesystem@0.8.4
- @stone-js/http-core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/env@0.8.3
- @stone-js/filesystem@0.8.3
- @stone-js/http-core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/http-core@0.8.2
  - @stone-js/config@0.8.2
  - @stone-js/env@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/http-core@0.8.1
  - @stone-js/config@0.8.1
  - @stone-js/env@0.8.1

All notable changes to the "Stone.js Tencent SCF HTTP Adapter" will be documented in this file.

## Unreleased

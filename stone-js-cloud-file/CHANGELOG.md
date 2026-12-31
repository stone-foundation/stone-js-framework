# Changelog

## 0.8.21

### Patch Changes

- aa2b8e3: feat(cloud-file): a disk can be handed a client the application already built

  Each driver built its own SDK client from the disk options, and imported the SDK to do it. An application that already holds a client (built once at start, tuned with its own retries or tracing, or running where the SDK is already loaded, as on AWS Lambda) had no way to say so: the driver built a second one beside it, and paid the import and the construction the application had already paid.

  The S3, GCS and Azure Blob drivers now accept an optional `client` on the disk, as the Redis limiter of `@stone-js/rate-limit` already does:

  ```ts
  { name: 's3', driver: 's3', bucket: 'uploads', client: s3 }
  ```

  It is an `S3Client`, a `Storage` from `@google-cloud/storage`, or a `BlobServiceClient` from `@azure/storage-blob`. A client the application supplies is left entirely alone: the driver never reconfigures it and never closes it, because whoever opened it closes it. The options that only existed to build a client (`credentials`, `connectionString`...) are then not used.

  What it spares depends on the SDK. The GCS driver imports nothing. The Azure driver imports nothing to read and write, but signed URLs still need `accountName` and `accountKey`, since the SDK does not hand a client's key back. The S3 driver still loads `@aws-sdk/client-s3` for the command classes a client is sent, which costs nothing where the application has loaded it to build the client; signed URLs take their region and credentials from that client.

  Without a `client`, nothing changes: the SDK is imported on first use and the driver builds its own client from the disk options. The new field is optional on `S3DriverOptions`, `GcsDriverOptions` and `AzureBlobDriverOptions`, so no existing configuration is affected.

  The README now documents the option. Its configuration example was also wrong: `defineConfig` takes a function, and handed a bare `{ filesystem: ... }` object it silently configured nothing. The examples now enable the module through its blueprint and configure it through `stone.filesystem`, and a test runs them.

- 0af446a: fix(cloud-file): a signed S3 upload URL binds the content type it was signed for, and the docs say what each provider binds

  `temporaryUploadUrl()` documented that the `contentType` option is bound into the signature. On S3 it was not: the AWS presigner never signs the `content-type` header unless it is told to, so a URL signed for `video/mp4` was `X-Amz-SignedHeaders=host` and storage accepted an upload of `application/zip`, or of no type at all. The driver now passes `signableHeaders: new Set(['content-type'])` to the presigner when a `contentType` is given, so the URL signs the header and S3 refuses, with `403 SignatureDoesNotMatch`, any upload whose `Content-Type` is not exactly the one in the returned `headers`. `contentLength` was already signed and still is. Checked against a local store that verifies Signature Version 4 the way S3 does, and against `@aws-sdk/s3-request-presigner` 3.0.0, 3.100.0, 3.300.0, 3.504.0, 3.726.1, 3.729.0 and 3.1091.0, which all sign the header with this option; S3-compatible stores (R2, MinIO, Spaces, OSS, COS) and a real S3 were not reached.

  **Behaviour change:** a client that uploaded to a `temporaryUploadUrl()` URL without sending the returned `content-type` header, or with another value, was accepted before and is refused now. A client that sends the returned `headers` unchanged is unaffected. Note that a browser `fetch` with a `File` body sets its own `Content-Type` when none is given, which then has to equal the signed one.

  Azure Blob: a service SAS, which is what the account key makes, cannot bind a request header, so neither the content type nor the size of an Azure upload is bound, and no driver change can make it so. The upload SAS used to carry the `contentType` as `rsct`, a parameter that only overrides the type of a _read_ response and that an upload SAS (create and write, no read) never uses; it is no longer put in the URL, and `contentType` is only returned in `headers` as a request to the client. The JSDoc of the three drivers and the README, which said the content type was bound into the signature, now say what each provider binds (key, expiry, content type, size), and that the application must read the type and the size from the storage after an Azure upload, and delete what it refuses. Google Cloud Storage already signed the `content-type` header and still ignores `contentLength`; that is now written down and pinned.

  No public type or export changes.

- dd54d4d: fix(cloud-file): a signed S3 upload URL no longer promises the checksum of an empty body

  From `@aws-sdk/client-s3` 3.729, the SDK checksums every request body by default (`requestChecksumCalculation` is `WHEN_SUPPORTED`). A presigned `PUT` URL is made before any body exists, so `temporaryUploadUrl()` returned a URL carrying `x-amz-checksum-crc32=AAAAAA==`, the CRC32 of an empty body, and `x-amz-sdk-checksum-algorithm=CRC32`. S3 compares the content a client then uploads with that checksum, so a real upload does not match what its own URL announces, and the signature covers the query string, so the client cannot drop the parameter.

  The S3 client the driver builds for itself is now created with `requestChecksumCalculation: 'WHEN_REQUIRED'`, so the signed upload URL carries no `x-amz-checksum-*` parameter and accepts any content. SDK versions before 3.729 ignore the key and never added the parameter, so the whole `@aws-sdk/client-s3` range the package accepts behaves the same. The one trade-off: `put()` through that client no longer sends the SDK's default checksum, as before 3.729.

  A `client` handed over by the application is not touched, because it is the application's. Build it with `requestChecksumCalculation: 'WHEN_REQUIRED'` if you call `temporaryUploadUrl()` with it; the option's documentation and the README now say so, and the README example does it. The GCS and Azure Blob drivers were checked and never had the problem.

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

- f002aaf: docs(filesystem, cloud-file): the agnostic signed-URL contract says what each provider binds, and the cloud-file description names its three drivers

  `TemporaryUploadUrlOptions.contentType` said it was "bound into the signature when set", `contentLength` that it was bound "if the driver supports it", and `SignedUpload.headers` that they were the headers "so the signature validates". The cloud-file README already says what each provider does (S3 signs the type and the length, Google Cloud Storage signs the type and ignores the length, Azure Blob binds neither, so the application reads `stat()` after the upload), and the JSDoc of the three drivers was corrected; the contract itself repeated the old promise. It now says the same, and that `x-ms-blob-type` on Azure is required by the provider but is not covered by the signature. The `@stone-js/cloud-file` package description still ended with "GCS and Azure Blob to follow" although both drivers ship; it now names the three. No behaviour changes: comments and package metadata only.

- Updated dependencies [800d94a]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [7f4a492]
- Updated dependencies [541a050]
- Updated dependencies [73fd240]
- Updated dependencies [f002aaf]
- Updated dependencies [e57d8bb]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/filesystem@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/core@0.8.16
- @stone-js/config@0.8.16
- @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/config@0.8.10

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
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/filesystem@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/filesystem@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/filesystem@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/filesystem@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/filesystem@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/filesystem@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Cloud File" module will be documented in this file.

## Unreleased

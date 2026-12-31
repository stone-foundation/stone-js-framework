# Stone.js - Cloud File

[![npm license](https://img.shields.io/npm/l/@stone-js/cloud-file)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/cloud-file)](https://www.npmjs.com/package/@stone-js/cloud-file)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/cloud-file)](https://www.npmjs.com/package/@stone-js/cloud-file)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

**Cloud storage for Stone.js.** Drivers for the agnostic `@stone-js/filesystem` contract, plus a signed-URL contract for direct-to-storage uploads and private downloads. Ships drivers for **S3** (and every S3-compatible store: Cloudflare R2, MinIO, DigitalOcean Spaces, Alibaba OSS, Tencent COS), **Google Cloud Storage** and **Azure Blob**.

---

## Introduction

Your domain talks to the agnostic `FileSystem` contract (`get`/`put`/`delete`/`url`/`readStream`…), never to a cloud SDK. This module supplies the cloud drivers and wires them into the container, so switching or mixing backends (`local`, `s3`, …) is configuration, not code. It also adds a **signed-URL** capability so a client can upload straight to the bucket and download private objects without proxying bytes through your app.

The cloud SDK is **never bundled**: it is an optional peer dependency, imported lazily on first use. Your module stays lean; you install only the SDK for the provider you actually use. If your application already builds its own client, [hand it over](#use-a-client-you-already-built) and the driver builds none.

## Installation

```bash
npm install @stone-js/cloud-file

# + the SDK for your provider:
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner   # S3 / R2 / MinIO / Spaces / OSS / COS
npm install @google-cloud/storage                              # Google Cloud Storage
npm install @azure/storage-blob                                # Azure Blob
```

> Peer dependencies: `@stone-js/core`, `@stone-js/filesystem`.

## Usage

Declarative (single disk):

```ts
import { StoneApp } from '@stone-js/core'
import { CloudFile } from '@stone-js/cloud-file'

@CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3' })
@StoneApp({ name: 'app' })
export class Application {}
```

`@CloudFile()` with no argument enables the module with its default, the `local` disk, exactly as registering `cloudFileBlueprint` does; the `driver` is only needed to choose another one.

Imperative / multi-disk via `stone.cloudFile`:

```ts
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])

// Then configure it. `defineConfig` takes a function: handed a bare `{ cloudFile: ... }`
// object it silently configures nothing.
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cloudFile', {
  default: 's3',
  disks: [
    { name: 's3', driver: 's3', bucket: 'uploads', region: 'eu-west-3' },
    { name: 'r2', driver: 's3', bucket: 'assets', endpoint: 'https://<acct>.r2.cloudflarestorage.com' }
  ]
}))
```

Inject the default disk (`cloudFile`) or the manager (`cloudFileManager`) anywhere. The container builds a class by
handing it itself, so a class names what it needs by destructuring its first parameter, never by declaring it as
a parameter property:

```ts
import type { FileSystem } from '@stone-js/filesystem'

export class UploadService {
  private readonly cloudFile: FileSystem

  constructor ({ cloudFile }: { cloudFile: FileSystem }) {       // the default disk
    this.cloudFile = cloudFile
  }

  async save (path: string, bytes: string | Buffer) { await this.cloudFile.put(path, bytes) }
}
```

A disk's `root` makes it a confined view of the bucket: `{ name: 'acme', driver: 's3', bucket: 'shared', root: 'tenants/acme' }` reads and writes only under `tenants/acme/`, so one bucket can serve several tenants. A path that would leave the root, one with a `..` segment (`../other/secret.txt`) or a NUL byte, is refused with a `CloudFileError` before the store is asked for anything, so a path taken from a request cannot reach another tenant's objects.

## Signed URLs (direct-to-cloud upload)

```ts
// issue a short-lived upload URL; the client PUTs the file straight to storage
const { url, method, headers } = await cloudFile.temporaryUploadUrl('avatars/1.png', {
  contentType: 'image/png',
  contentLength: file.size, // the exact size, in bytes, that the client will upload
  expiresIn: 600
})

// the client sends the bytes with exactly the headers it was handed
await fetch(url, { method, headers, body: file })

// later, a private download URL
const link = await cloudFile.temporaryUrl('avatars/1.png', { expiresIn: 60 })
```

Use `supportsSignedUrls(disk)` (from `@stone-js/filesystem`) to feature-detect before calling.

### What an upload URL binds

`contentType` and `contentLength` are required, on every driver. A URL signed without them would let whoever holds it upload anything, of any size, until it expires, so a call that leaves one out (or gives a type that is empty, or a length that is not a whole number of bytes) is refused with a `CloudFileError` that says what to declare. The same call therefore works on every storage; what the provider then holds the client to is its own. A signature holds the client to a value only when the provider can sign it. What each driver signs:

| | Object key | Expiry | `Content-Type` | Size (`contentLength`) |
|---|---|---|---|---|
| `s3` (and S3-compatible) | signed | signed | **signed**: another type, or none, is refused | **signed**: a body of another length is refused |
| `gcs` | signed | signed | **signed**: the client must send the same value | **signed**, as a content length range of exactly that size: the client must send the returned `x-goog-content-length-range` header |
| `azure` | signed (one blob, create and write only) | signed | **not bound** | **not bound**: it is required, and not used |

- **Send the returned `headers`, unchanged.** On S3 and GCS the `content-type` in `headers` is part of the signature (and so is `x-goog-content-length-range` on GCS), so storage refuses a request that departs from it (S3 answers `403 SignatureDoesNotMatch`). A browser `fetch` with a `File` body sets its own `Content-Type` when you give none, so always pass `headers`. An S3 upload signs the `Content-Length` too, but the HTTP client sets that header from the body, so it is not in `headers`.
- **Azure binds neither with the SAS the driver makes.** The driver signs with the account key, which makes a service SAS: it names a blob, permissions and an expiry, and has no field for a request header (its `rsct` parameter only overrides the type of a *read* response, so an upload URL carries none). A client may send any `Content-Type`, or none, and any number of bytes, and Azure stores them. `contentType` is only returned in `headers` as a request to the client; `x-ms-blob-type: BlockBlob` in `headers` is what Azure requires of every upload.
- **Whatever a provider does not bind, check afterwards, on the storage.** Never take the type or the size from the client's word:

```ts
// after the client reports the upload: ask the storage, not the client
const { size, mimeType } = await cloudFile.stat(key)

if (mimeType !== 'image/png' || size > 5_000_000) {
  await cloudFile.delete(key) // do not keep what you refuse
  throw new Error('The uploaded file is not acceptable.')
}
```

A signature never looks at the bytes either: a file that says it is a PNG is still only a file that says so.

The S3 and Azure rows are tested with the real drivers and SDKs against a local store that checks the signature the way the provider does (Signature Version 4 for S3, a service SAS for Azure). The Google Cloud Storage row is what its SDK signs, read from the signed URL offline. No real S3, R2, MinIO, Spaces, OSS, COS, Google Cloud Storage or Azure account was reached, and S3-compatible stores are assumed to verify signed headers as S3 does.

## Your own disk

A disk the three drivers do not cover is declared next to the others, with a `factory` instead of a `driver`. It is called on first use with the disk's configuration and the container the disk is built in, so it reaches your own services there:

```ts
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cloudFile', {
  default: 'vault',
  disks: [{ name: 'vault', factory: (config, container) => new VaultFileSystem(container.make('vaultClient')) }]
}))
```

Declare it in the configuration, not on the manager from a provider: the container is built again for every event, so a factory registered on the manager during one event is gone for the next. A disk with neither a known `driver` nor a `factory` is refused with a `CloudFileError` when the module registers; a disk with no `driver` is a `local` one.

## S3-compatible stores

Point the S3 driver at any S3-compatible endpoint: Cloudflare R2, MinIO (`forcePathStyle: true`), DigitalOcean Spaces, Alibaba OSS, Tencent COS. Set `endpoint` (and `forcePathStyle` where required); everything else is identical.

## Use a client you already built

By default a driver imports its SDK on first use and builds its own client from the disk's options. An application that already has a client (built once at start, shared with the rest of the code, tuned with its own retries or tracing, or in a FaaS runtime where the SDK is already loaded) hands it over as `client`:

```ts
import { S3Client } from '@aws-sdk/client-s3'
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

// 'WHEN_REQUIRED' keeps signed upload URLs free of a checksum that S3 would refuse (see below)
const s3 = new S3Client({ region: 'eu-west-3', requestChecksumCalculation: 'WHEN_REQUIRED' })

export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])

export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cloudFile', {
  default: 's3',
  disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
}))
```

The decorator takes it the same way: `@CloudFile({ driver: 's3', bucket: 'uploads', client: s3 })`.

| Driver | `client` is | Without `client` |
|---|---|---|
| `s3` | an `S3Client` from `@aws-sdk/client-s3` | built from `region`, `endpoint`, `forcePathStyle`, `credentials` |
| `gcs` | a `Storage` from `@google-cloud/storage` | built from `projectId`, `keyFilename`, `credentials` |
| `azure` | a `BlobServiceClient` from `@azure/storage-blob` | built from `connectionString`, or `accountName` + `accountKey` |

**A client you supply is left entirely alone.** The driver never reconfigures it and never closes it: whoever opened it closes it. The options that only existed to build a client (`credentials`, `connectionString`...) are not used. Without a `client`, nothing changes.

What a client does and does not spare you:

- **GCS**: the driver never imports `@google-cloud/storage`.
- **S3**: the driver still loads `@aws-sdk/client-s3` for the command classes a client is sent, which costs nothing where your application has loaded it to build the client. Signed URLs take their region and credentials from your client, and their checksum behavior too. From `@aws-sdk/client-s3` 3.729, a client left at the SDK default signs an upload URL that carries the CRC32 of an empty body, and S3 refuses any real upload made to it. If you call `temporaryUploadUrl()`, build your client with `requestChecksumCalculation: 'WHEN_REQUIRED'`, as above. The client the driver builds itself already does.
- **Azure**: reading and writing never import `@azure/storage-blob`. Signed URLs still need `accountName` and `accountKey` on the disk, since the SDK does not hand a client's key back.

## Documentation

See the [official documentation](https://stonejs.dev/docs/extensions/cloud-file) for the full guide.

## License

[MIT](./LICENSE)

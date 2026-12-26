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

Imperative / multi-disk via `stone.filesystem`:

```ts
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])

// Then configure it. `defineConfig` takes a function: handed a bare `{ filesystem: ... }`
// object it silently configures nothing.
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.filesystem', {
  default: 's3',
  disks: [
    { name: 's3', driver: 's3', bucket: 'uploads', region: 'eu-west-3' },
    { name: 'r2', driver: 's3', bucket: 'assets', endpoint: 'https://<acct>.r2.cloudflarestorage.com' }
  ]
}))
```

Inject the default disk (`fileSystem`) or the manager (`storage`) anywhere:

```ts
export class UploadService {
  constructor (private readonly fileSystem) {}       // the default disk
  async save (path, bytes) { await this.fileSystem.put(path, bytes) }
}
```

## Signed URLs (direct-to-cloud upload)

```ts
// issue a short-lived upload URL; the client PUTs the file straight to storage
const { url, method, headers } = await fileSystem.temporaryUploadUrl('avatars/1.png', {
  contentType: 'image/png',
  expiresIn: 600
})

// later, a private download URL
const link = await fileSystem.temporaryUrl('avatars/1.png', { expiresIn: 60 })
```

Use `supportsSignedUrls(disk)` (from `@stone-js/filesystem`) to feature-detect before calling.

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

export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.filesystem', {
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

# Cloud file (`@stone-js/cloud-file`)

Cloud drivers (S3 and every S3-compatible store, Google Cloud Storage, Azure Blob) for the agnostic
`FileSystem` contract of `@stone-js/filesystem`, plus signed URLs for direct-to-storage uploads and
private downloads. The domain talks to `fileSystem` (the default disk) or `storage` (the disk manager),
never to a cloud SDK. The SDK of the provider is an optional peer dependency, imported on first use.

## Activate

Decorator form, one disk per `@CloudFile` (stacked decorators add disks, the topmost is the default; `@StoneApp` on the last line of the stack):

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'

@CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3' })
@Routing()
@StoneApp({ name: 'media' })
export class Application {}
```

Blueprint form, same module, same `stone.filesystem` key, any number of disks (JavaScript):

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

export const BlueprintApplication = defineStoneApp({ name: 'media' }, [routerBlueprint, cloudFileBlueprint])

// defineConfig takes a FUNCTION: handed a bare object it configures nothing.
export const FilesConfig = defineConfig((blueprint) => blueprint.set('stone.filesystem', {
  default: 'media',
  disks: [
    { name: 'media', driver: 's3', bucket: 'media', region: 'eu-west-3' },
    { name: 'archive', driver: 's3', bucket: 'archive', endpoint: 'https://acct.r2.cloudflarestorage.com' }
  ]
}))
```

## Example

No cloud is needed to run it: the disk is handed a `client` (anything that answers `send`), here a bucket in
memory. The driver still builds the real SDK commands, so the keys and bodies are exactly what S3 would receive.

```ts
import { StoneApp } from '@stone-js/core'
import type { FileSystem } from '@stone-js/filesystem'
import { jsonHttpResponse, type IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'

export const objects = new Map<string, Buffer>()

const bucket = {
  send: async (command: { constructor: { name: string }, input: { Key: string, Body?: string } }) => {
    const { Key, Body } = command.input
    if (command.constructor.name === 'PutObjectCommand') { objects.set(Key, Buffer.from(Body ?? '')); return {} }
    const found = objects.get(Key)
    if (found === undefined) { throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }) }
    return { ContentLength: found.length, Body: { transformToByteArray: async () => new Uint8Array(found) } }
  }
}

// `root` is a key prefix inside the bucket. Without `client`, the driver builds one from region, endpoint, credentials.
@CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3', root: 'app', client: bucket })
@Routing()
@StoneApp({ name: 'media' })
export class Application {}

@EventHandler('/notes')
export class NoteController {
  private readonly fileSystem: FileSystem

  // Destructure the first parameter: a parameter property gets the container itself.
  constructor ({ fileSystem }: { fileSystem: FileSystem }) { this.fileSystem = fileSystem }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  async save (event: IncomingHttpEvent) {
    const { name, text } = event.getBody<{ name: string, text: string }>({ name: '', text: '' })
    await this.fileSystem.put(`notes/${name}`, text)
    return { saved: name, url: await this.fileSystem.url(`notes/${name}`) }
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/:name')
  async show (event: IncomingHttpEvent) {
    const path = `notes/${String(event.getParam('name'))}`
    if (!await this.fileSystem.exists(path)) { return jsonHttpResponse({ error: 'missing' }, 404) }
    return { text: await this.fileSystem.getText(path) }
  }
}
```

- The contract: `exists`, `get`, `getText`, `put`, `delete`, `copy`, `move`, `stat`, `size`, `mimeType`, `files`, `readStream`, `writeStream`, `url`.
- `fileSystem` is the default disk, `storage.disk('archive')` another one (`storage.has(name)` tests it).

## Signed URLs

The client uploads straight to the bucket; the application only signs. Signing is local (no network call).
`url()` is the PUBLIC address of the object and is never signed: a private object needs `temporaryUrl()`.

```ts
import { StoneApp } from '@stone-js/core'
import type { FileSystem, SignedUrlCapable } from '@stone-js/filesystem'
import { EventHandler, Post, Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'

// Omit `credentials` in production: the provider's default chain (environment, role) is used.
@CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3', credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'example-secret' } })
@Routing()
@StoneApp({ name: 'avatars' })
export class Application {}

@EventHandler('/avatars')
export class AvatarController {
  private readonly fileSystem: FileSystem & SignedUrlCapable

  constructor ({ fileSystem }: { fileSystem: FileSystem & SignedUrlCapable }) { this.fileSystem = fileSystem }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  async create () {
    const { url, method, headers } = await this.fileSystem.temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', expiresIn: 600 })
    return { url, method, headers, download: await this.fileSystem.temporaryUrl('avatars/1.png', { expiresIn: 60 }) }
  }
}
```

## Config

| Disk key | Meaning |
|---|---|
| `name`, `driver` | Disk name (`storage.disk(name)`), `s3`, `gcs`, `azure` (or `local`, see pitfalls). |
| `root` | Key prefix inside the bucket. |
| `client` | A client you built (`S3Client`, `Storage`, `BlobServiceClient`), left alone: never reconfigured, never closed. |
| `baseUrl` | Public base of `url()` (a CDN). |
| `signedUrlExpiresIn` | Default lifetime of signed URLs, seconds (900). |

| Driver | SDK to install | Without `client`, built from |
|---|---|---|
| `s3` (R2, MinIO, Spaces, OSS, COS) | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | `bucket`, `region`, `endpoint`, `forcePathStyle`, `credentials` |
| `gcs` | `@google-cloud/storage` | `bucket`, `projectId`, `keyFilename`, `credentials` |
| `azure` | `@azure/storage-blob` | `container`, `connectionString` or `accountName` + `accountKey` |

## Pitfalls

- **Symptom:** `storage.disk('scratch')` fails with `FilesystemError: No storage disk registered under "scratch".` for a disk declared `{ name: 'scratch', driver: 'local', root: '/data' }`.
  **Cause:** this module never registers a `local` disk and drops every option of one. The only local disk is the built-in `local`, rooted at the process working directory, whatever `root` says.
  **Fix:** root it yourself, `storage.registerFactory('local', () => LocalFileSystem.create({ root }))` (`LocalFileSystem` from `@stone-js/filesystem`), and in tests never write through the built-in one.
- **Symptom:** `temporaryUploadUrl is not a function` (or `temporaryUrl`).
  **Cause:** only cloud disks sign; a `local` disk has no such method.
  **Fix:** feature-detect with `supportsSignedUrls(disk)` from `@stone-js/filesystem`.
- **Symptom:** the first use of a disk throws `CloudFileError: An S3 disk requires a `bucket`.` (or the driver is unknown: `Unknown cloud-file driver "ftp" for disk "ftp".` on the first event).
  **Cause:** disks are built lazily; the driver name is checked when providers register.
  **Fix:** give `bucket`; use `s3`, `gcs`, `azure`.
- **Symptom:** an `<img src>` built from `url()` answers 403 on a private bucket.
  **Cause:** `url()` is the public address, unsigned.
  **Fix:** `temporaryUrl(path, { expiresIn })`.
- **Symptom:** an upload to a signed URL is refused by S3 although signing succeeded (supplied `S3Client` only).
  **Cause:** from `@aws-sdk/client-s3` 3.729 a client at the SDK default signs the checksum of an empty body into the URL; the client the driver builds sets `requestChecksumCalculation: 'WHEN_REQUIRED'`. Not re-measured here (needs the real SDK client).
  **Fix:** build your client with `requestChecksumCalculation: 'WHEN_REQUIRED'`.

# Direct-to-cloud uploads with signed URLs

A Stone.js starter for **uploading large files without proxying the bytes through your API**, the
recipe from
[Direct-to-cloud file uploads with signed URLs](https://stonejs.dev/blog/signed-url-file-uploads).

## The idea

The client asks your API for permission, sends the file straight to the bucket, then tells your API
what it sent. Your API only ever sees small JSON, and it checks the bucket before it believes the
client.

| Step | Route | What it does |
| ---- | ----- | ------------ |
| 1 | `POST /uploads/sign` | Takes `{ contentType, size }`, refuses anything outside the allow-list (MP4 or WebM, up to 2 GB), and answers a signed `PUT` target for **one new key the server makes** (`uploads/<uuid>`), valid for 5 minutes. The answer is `{ key, url, method, headers, expiresIn }`. |
| 2 | `PUT <url>` | The client sends the bytes to the bucket with the returned method and headers. Your API is not on this path. |
| 3 | `POST /uploads/complete` | Takes `{ key, title }`. Accepts only a key of the shape `/sign` hands out, asks the bucket whether the object exists, reads its size and content type, and **deletes and refuses** what is too big or not an allowed type. Otherwise it records `{ key, title, size, contentType }` and answers `201`. |

What the signature enforces depends on the provider. On S3 and S3-compatible stores the announced
size and content type are signed, so a body of another length or another type is refused by storage
(`403`). Google Cloud Storage signs the type and not the size, and Azure Blob signs neither. That is
why step 3 reads the object back instead of trusting the announcement, whatever the provider.
Nothing is remembered between the two calls: the object in the bucket is the state, and any instance
can finish an upload another one started.

## Run it

```bash
npm install
```

Point it at a bucket and give the AWS SDK credentials the way you always do (environment variables,
shared config or a role). Nothing is stored in the code.

```bash
export UPLOADS_BUCKET=my-bucket          # default: uploads
export AWS_REGION=eu-west-3              # default: eu-west-3
export AWS_ACCESS_KEY_ID=...
export AWS_SECRET_ACCESS_KEY=...
# Only for an S3-compatible store (Cloudflare R2, MinIO, DigitalOcean Spaces...), not for AWS S3:
# export UPLOADS_ENDPOINT=https://<account>.r2.cloudflarestorage.com

npm run dev                              # http://localhost:8080, or set PORT
```

Then play the three steps:

```bash
# 1. ask for an upload target (the answer holds key, url, method and headers)
curl -s -X POST localhost:8080/uploads/sign \
  -H 'content-type: application/json' \
  -d '{"contentType":"video/mp4","size":11}'

# 2. PUT the bytes straight to the returned url, with the returned headers (the type is signed)
printf 'hello world' | curl -s -X PUT '<url>' -H 'content-type: video/mp4' --data-binary @-

# 3. tell the API what you sent
curl -s -X POST localhost:8080/uploads/complete \
  -H 'content-type: application/json' \
  -d '{"key":"<key>","title":"My cat"}'
```

`npm run build` then `npm run preview` runs the built server instead.

### Switch the provider

The controller talks to the `fileSystem` that `@CloudFile` binds, so Google Cloud Storage or Azure Blob
is a different disk in `app/Application.ts` and the matching SDK (`@google-cloud/storage` or
`@azure/storage-blob`), not a different controller. Check what each one signs in the article before
you rely on it: Google Cloud Storage signs the content type and ignores the length, Azure signs
neither, and on Azure the client must also send the `x-ms-blob-type` header the driver returns.

## Test

```bash
npm test
```

The tests boot the **real application** in memory with `createTestApp` and send it real events. The
S3 driver and the AWS presigner are the real ones. Only the storage is replaced, by a small S3 on a
local port (`tests/support/FakeS3.ts`) that checks the presigned `PUT` the way S3 does. No AWS account
and no credential is involved: the credentials the tests set are placeholders the fake accepts.

They cover the signed target, a key the client cannot choose, every refusal on `/sign`, the whole
flow across two separate boots, a body of another length or another type refused by storage, a key
never uploaded, keys the server did not hand out, an object of a type that is not allowed and an
oversized one deleted on `/complete`, a bucket that cannot be read (5xx, not "no such upload"), and a
disk that cannot sign (5xx, not 400).

## What to change

- **`app/Files.ts`** is a stand-in for your database: it returns the record and keeps nothing. Replace
  `save` with an insert. A Stone.js service lives for one event, so a list kept in it would be lost.
- **`ALLOWED_TYPES` and `MAX_BYTES`** in `app/UploadController.ts` are the allow-list and the size
  limit, and both `/sign` and `/complete` read them.
- **`app/Application.ts`** declares the disk. The S3 driver builds its client with
  `requestChecksumCalculation: 'WHEN_REQUIRED'`, so the signed upload URL carries no checksum and
  accepts any content. If you hand the disk your own `client`, build it with that setting too:
  from `@aws-sdk/client-s3` 3.729 a client without it puts the checksum of an empty body in the URL,
  and S3 refuses a real file against it.

## What this does not do

- **Decide who may ask.** `/sign` grants write access to your bucket. Guard it like any write route,
  and put the caller's id in the key if files belong to users, so `/complete` can check it. A caller
  who reports a key someone else uploaded is recorded: nothing here ties a key to its owner.
- **Inspect the content.** No type sniffing and no malware scan. The content type it checks is the one
  the client declared, signed on S3 and Google Cloud Storage, only requested on Azure.
- **Configure the bucket.** A browser uploads to another origin, so the bucket needs a CORS rule that
  allows `PUT` and the `content-type` header from your site.
- **Split or resume.** One signed `PUT` per file, no multipart.
- **Clean up.** An object that was uploaded and never confirmed stays in the bucket. Expire the
  `uploads/` prefix with a lifecycle rule at the provider.
- **Notify you.** The client calling `/complete` is the signal. The module does not listen to storage
  events.
- **Repeat protection.** Calling `/complete` twice for the same key saves two records. Make `save`
  idempotent on `key`.

## Notes

- `vite` is pinned to 6 in `devDependencies` on purpose. `stone test` tells the test runner to read
  decorators in the 2023-11 form through esbuild, and Vite 8 uses another transformer that ignores
  that setting: the suite then stops with "Class decorators must be used with the 2023-11 decorators
  proposal". Remove the pin when `stone test` supports Vite 8.
- The AWS SDK packages are dependencies on purpose. `@stone-js/cloud-file` treats every cloud SDK as an
  optional peer and never installs one, so without them the first `/sign` fails with a `CloudFileError`.

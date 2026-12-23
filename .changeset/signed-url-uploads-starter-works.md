---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the signed-url-uploads starter installs, runs and is tested against the real app

The starter did not work from a plain install. The S3 driver needs `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`, which `@stone-js/cloud-file` declares as optional peers, so a plain `npm install` left them out and the first `POST /uploads/sign` answered 500 with a `CloudFileError`. Both are now dependencies of the starter.

It also followed the article loosely. It now matches the verified recipe:

- `/sign` checks the announced content type and size, picks the key itself (`uploads/<uuid>`) and signs the length. Before, the client chose the key (`avatars/<id>.png` from the body, default `file`), so clients overwrote each other, and nothing was checked.
- `/complete` takes only a key of the shape `/sign` hands out, asks the bucket whether the object exists, reads its size and content type, and deletes and refuses what is too big or not an allowed type. Before, it recorded anything it was sent and never looked at the bucket. S3 does not sign the content type, so this check is the one that enforces it.
- The records no longer live in an array in a service: a Stone.js service lives for one event. `Files` is a stand-in for your database.
- A default disk that cannot sign (the local disk) is a 500, a deployment mistake, instead of a 400.
- The signed URL no longer carries the checksum of an empty body that recent AWS SDKs add and S3 refuses for a real file: the app asks the SDK to compute a checksum only when an operation requires one.
- The bucket, region and an S3-compatible endpoint come from `UPLOADS_BUCKET`, `AWS_REGION` and `UPLOADS_ENDPOINT`. Credentials come from the AWS default chain.
- `GET /uploads/:id/url` is gone: with no store behind it, a read URL could not be tied to a key the API had checked, and the article does not teach it.

The tests used to mock the framework decorators and a fake event, so they passed while the app answered 500. They now boot the real app with `createTestApp`, run the real S3 driver and the real AWS presigner against a small fake S3 on a local port (no AWS account, no credential), and assert status, body and what lands in the bucket. `vite` is pinned to 7 in `devDependencies`, because `stone test` does not apply its decorator settings under Vite 8.

---
"@stone-js/cloud-file": patch
---

fix(cloud-file): a signed S3 upload URL no longer promises the checksum of an empty body

From `@aws-sdk/client-s3` 3.729, the SDK checksums every request body by default (`requestChecksumCalculation` is `WHEN_SUPPORTED`). A presigned `PUT` URL is made before any body exists, so `temporaryUploadUrl()` returned a URL carrying `x-amz-checksum-crc32=AAAAAA==`, the CRC32 of an empty body, and `x-amz-sdk-checksum-algorithm=CRC32`. S3 compares the content a client then uploads with that checksum, so a real upload does not match what its own URL announces, and the signature covers the query string, so the client cannot drop the parameter.

The S3 client the driver builds for itself is now created with `requestChecksumCalculation: 'WHEN_REQUIRED'`, so the signed upload URL carries no `x-amz-checksum-*` parameter and accepts any content. SDK versions before 3.729 ignore the key and never added the parameter, so the whole `@aws-sdk/client-s3` range the package accepts behaves the same. The one trade-off: `put()` through that client no longer sends the SDK's default checksum, as before 3.729.

A `client` handed over by the application is not touched, because it is the application's. Build it with `requestChecksumCalculation: 'WHEN_REQUIRED'` if you call `temporaryUploadUrl()` with it; the option's documentation and the README now say so, and the README example does it. The GCS and Azure Blob drivers were checked and never had the problem.

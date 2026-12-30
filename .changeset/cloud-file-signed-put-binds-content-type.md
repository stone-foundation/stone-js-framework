---
"@stone-js/cloud-file": patch
---

fix(cloud-file): a signed S3 upload URL binds the content type it was signed for, and the docs say what each provider binds

`temporaryUploadUrl()` documented that the `contentType` option is bound into the signature. On S3 it was not: the AWS presigner never signs the `content-type` header unless it is told to, so a URL signed for `video/mp4` was `X-Amz-SignedHeaders=host` and storage accepted an upload of `application/zip`, or of no type at all. The driver now passes `signableHeaders: new Set(['content-type'])` to the presigner when a `contentType` is given, so the URL signs the header and S3 refuses, with `403 SignatureDoesNotMatch`, any upload whose `Content-Type` is not exactly the one in the returned `headers`. `contentLength` was already signed and still is. Checked against a local store that verifies Signature Version 4 the way S3 does, and against `@aws-sdk/s3-request-presigner` 3.0.0, 3.100.0, 3.300.0, 3.504.0, 3.726.1, 3.729.0 and 3.1091.0, which all sign the header with this option; S3-compatible stores (R2, MinIO, Spaces, OSS, COS) and a real S3 were not reached.

**Behaviour change:** a client that uploaded to a `temporaryUploadUrl()` URL without sending the returned `content-type` header, or with another value, was accepted before and is refused now. A client that sends the returned `headers` unchanged is unaffected. Note that a browser `fetch` with a `File` body sets its own `Content-Type` when none is given, which then has to equal the signed one.

Azure Blob: a service SAS, which is what the account key makes, cannot bind a request header, so neither the content type nor the size of an Azure upload is bound, and no driver change can make it so. The upload SAS used to carry the `contentType` as `rsct`, a parameter that only overrides the type of a *read* response and that an upload SAS (create and write, no read) never uses; it is no longer put in the URL, and `contentType` is only returned in `headers` as a request to the client. The JSDoc of the three drivers and the README, which said the content type was bound into the signature, now say what each provider binds (key, expiry, content type, size), and that the application must read the type and the size from the storage after an Azure upload, and delete what it refuses. Google Cloud Storage already signed the `content-type` header and still ignores `contentLength`; that is now written down and pinned.

No public type or export changes.

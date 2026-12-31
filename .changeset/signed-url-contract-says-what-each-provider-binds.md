---
"@stone-js/filesystem": patch
"@stone-js/cloud-file": patch
---

docs(filesystem, cloud-file): the agnostic signed-URL contract says what each provider binds, and the cloud-file description names its three drivers

`TemporaryUploadUrlOptions.contentType` said it was "bound into the signature when set", `contentLength` that it was bound "if the driver supports it", and `SignedUpload.headers` that they were the headers "so the signature validates". The cloud-file README already says what each provider does (S3 signs the type and the length, Google Cloud Storage signs the type and ignores the length, Azure Blob binds neither, so the application reads `stat()` after the upload), and the JSDoc of the three drivers was corrected; the contract itself repeated the old promise. It now says the same, and that `x-ms-blob-type` on Azure is required by the provider but is not covered by the signature. The `@stone-js/cloud-file` package description still ended with "GCS and Azure Blob to follow" although both drivers ship; it now names the three. No behaviour changes: comments and package metadata only.

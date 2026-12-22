---
"@stone-js/cloud-file": patch
---

feat(cloud-file): a disk can be handed a client the application already built

Each driver built its own SDK client from the disk options, and imported the SDK to do it. An application that already holds a client (built once at start, tuned with its own retries or tracing, or running where the SDK is already loaded, as on AWS Lambda) had no way to say so: the driver built a second one beside it, and paid the import and the construction the application had already paid.

The S3, GCS and Azure Blob drivers now accept an optional `client` on the disk, as the Redis limiter of `@stone-js/rate-limit` already does:

```ts
{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }
```

It is an `S3Client`, a `Storage` from `@google-cloud/storage`, or a `BlobServiceClient` from `@azure/storage-blob`. A client the application supplies is left entirely alone: the driver never reconfigures it and never closes it, because whoever opened it closes it. The options that only existed to build a client (`credentials`, `connectionString`...) are then not used.

What it spares depends on the SDK. The GCS driver imports nothing. The Azure driver imports nothing to read and write, but signed URLs still need `accountName` and `accountKey`, since the SDK does not hand a client's key back. The S3 driver still loads `@aws-sdk/client-s3` for the command classes a client is sent, which costs nothing where the application has loaded it to build the client; signed URLs take their region and credentials from that client.

Without a `client`, nothing changes: the SDK is imported on first use and the driver builds its own client from the disk options. The new field is optional on `S3DriverOptions`, `GcsDriverOptions` and `AzureBlobDriverOptions`, so no existing configuration is affected.

The README now documents the option. Its configuration example was also wrong: `defineConfig` takes a function, and handed a bare `{ filesystem: ... }` object it silently configured nothing. The examples now enable the module through its blueprint and configure it through `stone.filesystem`, and a test runs them.

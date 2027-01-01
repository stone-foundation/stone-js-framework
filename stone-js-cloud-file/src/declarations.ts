import type { IContainer } from '@stone-js/core'
import type { FileSystem, FileSystemOptions } from '@stone-js/filesystem'

/**
 * Built-in driver identifiers. `local` is provided by `@stone-js/filesystem`; `s3` (and every
 * S3-compatible store: Cloudflare R2, MinIO, DigitalOcean Spaces, Alibaba OSS, Tencent COS) by this
 * module. `gcs` and `azure` follow.
 */
export type CloudFileDriver = 'local' | 's3' | 'gcs' | 'azure'

/**
 * A factory that builds a {@link FileSystem} driver from disk options. The module keeps one per
 * built-in driver (`s3`, `gcs`, `azure`). An application that needs its own driver declares it on
 * the disk, next to the others, with a `factory` instead of a `driver`:
 * `disks: [{ name: 'mine', factory: (config, container) => myDisk }]`. It is called on first use
 * with the disk's configuration and the container the disk is built in, so it reaches the
 * application's own services there. A factory that needs only its configuration can ignore the
 * container. A disk with neither a known `driver` nor a `factory` is refused with a `CloudFileError`
 * when the module registers.
 */
export type CloudFileDriverFactory = (config: DiskConfig, container: IContainer) => FileSystem

/**
 * Options common to every disk, plus the driver selector. Driver-specific options live alongside
 * (e.g. `bucket`/`region` for S3); the driver reads what it needs.
 */
export interface DiskConfig extends FileSystemOptions {
  /** The disk name, used to resolve it via `cloudFileManager.disk(name)`. */
  name: string
  /** Which driver backs this disk. Defaults to `local`, and ignored when `factory` is given. */
  driver?: CloudFileDriver | (string & {})
  /**
   * Build the disk yourself, instead of naming a driver this package ships. Called on first use
   * with this configuration and the container the disk is built in.
   */
  factory?: CloudFileDriverFactory
  /** Driver-specific options (see {@link S3DriverOptions}). */
  [key: string]: unknown
}

/**
 * Options for the S3 (and S3-compatible) driver.
 */
export interface S3DriverOptions extends FileSystemOptions {
  /** The bucket name. */
  bucket: string
  /** The region (required by AWS; optional for some S3-compatible stores). */
  region?: string
  /** A custom endpoint for S3-compatible stores (R2, MinIO, OSS, COS). */
  endpoint?: string
  /** Use path-style addressing (`endpoint/bucket/key`), required by MinIO and some stores. */
  forcePathStyle?: boolean
  /** Static credentials; omit to use the provider's default credential chain (env, role, etc.). */
  credentials?: {
    accessKeyId: string
    secretAccessKey: string
    sessionToken?: string
  }
  /** Default expiry (seconds) for signed URLs. Defaults to 900 (15 min). */
  signedUrlExpiresIn?: number
  /**
   * An S3 client the application already built (an `S3Client` from `@aws-sdk/client-s3`, or anything
   * that answers `send`), to use instead of building one from these options.
   *
   * A client the application supplies is left entirely alone: the driver never reconfigures it and
   * never closes it, because whoever opened it closes it. With one, `credentials` has nothing left to
   * configure and is not used; `region`, `endpoint` and `forcePathStyle` still shape the public URL
   * of `url()`. The driver still loads `@aws-sdk/client-s3` for the command classes a
   * client is sent, which costs nothing where the application has loaded it to build the client.
   * Without a `client`, the driver builds its own, exactly as before.
   *
   * Signed upload URLs are signed as that client is configured. `@aws-sdk/client-s3` 3.729 and later
   * checksum every request body by default (`requestChecksumCalculation: 'WHEN_SUPPORTED'`), and a
   * signed `PUT` URL then announces the checksum of an empty body, which S3 holds the real upload to
   * and refuses. The client the driver builds sets `'WHEN_REQUIRED'` to avoid it; a client the
   * application supplies is left alone, so build it with `requestChecksumCalculation: 'WHEN_REQUIRED'`
   * if `temporaryUploadUrl()` is used with it.
   */
  client?: unknown
}

/**
 * Options for the Google Cloud Storage driver.
 */
export interface GcsDriverOptions extends FileSystemOptions {
  /** The bucket name. */
  bucket: string
  /** The GCP project id (optional when inferred from credentials/environment). */
  projectId?: string
  /** Path to a service-account key file. */
  keyFilename?: string
  /** Inline service-account credentials (alternative to `keyFilename`). */
  credentials?: { client_email: string, private_key: string }
  /** Default expiry (seconds) for signed URLs. Defaults to 900 (15 min). */
  signedUrlExpiresIn?: number
  /**
   * A `Storage` client the application already built (from `@google-cloud/storage`, or anything that
   * answers `bucket(name)`), to use instead of building one from these options.
   *
   * A client the application supplies is left entirely alone: the driver never reconfigures it and
   * never closes it, because whoever opened it closes it. With one, `projectId`, `keyFilename` and
   * `credentials` are not used, and `@google-cloud/storage` is never imported by the driver. Without
   * a `client`, the driver imports the SDK and builds its own, exactly as before.
   */
  client?: unknown
}

/**
 * Options for the Azure Blob Storage driver.
 */
export interface AzureBlobDriverOptions extends FileSystemOptions {
  /** The container name (used as the disk's "bucket"). */
  container: string
  /** A full connection string (alternative to account name + key). */
  connectionString?: string
  /** The storage account name (required for signed URLs when no connection string). */
  accountName?: string
  /** The storage account key (required for signed URLs). */
  accountKey?: string
  /** Default expiry (seconds) for signed URLs. Defaults to 900 (15 min). */
  signedUrlExpiresIn?: number
  /**
   * A `BlobServiceClient` the application already built (from `@azure/storage-blob`, or anything that
   * answers `getContainerClient(name)`), to use instead of building one from these options.
   *
   * A client the application supplies is left entirely alone: the driver never reconfigures it and
   * never closes it, because whoever opened it closes it. With one, `connectionString` is not needed
   * and reading and writing never import `@azure/storage-blob`. Signed URLs are the exception: the
   * SDK does not hand a client's key back, so they still need `accountName` and `accountKey`, and the
   * SDK's signing helpers. Without a `client`, the driver builds its own, exactly as before.
   */
  client?: unknown
}

/**
 * The `stone.cloudFile` configuration bucket.
 */
export interface CloudFileConfig {
  /** The default disk name (resolved by `cloudFileManager.disk()` / injected as `cloudFile`). */
  default?: string
  /** The disks to register. */
  disks?: DiskConfig[]
}

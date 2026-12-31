import type { FileSystem } from './FileSystem'

/**
 * Options for a temporary (signed) download URL.
 */
export interface TemporaryUrlOptions {
  /** Seconds until the URL expires (driver default applies when omitted). */
  expiresIn?: number
  /** Force a `Content-Type` on the response (e.g. inline preview vs download). */
  responseContentType?: string
  /** Force a `Content-Disposition` on the response (e.g. `attachment; filename="x"`). */
  responseContentDisposition?: string
}

/**
 * A signed upload target: the URL to `PUT` to, the method, and the headers the client must send
 * (e.g. `Content-Type`).
 */
export interface SignedUpload {
  /** The signed URL to upload to. */
  url: string
  /** The HTTP method to use (usually `PUT`). */
  method: string
  /**
   * Headers the client MUST send, unchanged. Some are covered by the signature (`content-type` on S3
   * and Google Cloud Storage, and `x-goog-content-length-range` on Google Cloud Storage), so a request
   * that departs from them is refused; others are only required by the provider (`x-ms-blob-type` on
   * Azure Blob, which the signature does not cover).
   */
  headers: Record<string, string>
  /** Seconds until the URL expires. */
  expiresIn: number
}

/**
 * Options for a temporary (signed) upload URL.
 *
 * The upload has to be declared. A URL signed without the type and the size it will carry would let
 * whoever holds it upload anything, of any size, until it expires, so a driver refuses to sign one.
 */
export interface TemporaryUploadUrlOptions {
  /** Seconds until the URL expires (driver default applies when omitted). */
  expiresIn?: number
  /**
   * The `Content-Type` the client will upload with. Required. S3 and Google Cloud Storage sign it: the
   * client must send exactly the value returned in `headers`. Azure Blob does not bind it (the service
   * SAS this driver makes has no field for a request header): read it back with `stat()` after the upload.
   */
  contentType: string
  /**
   * The exact `Content-Length` of the upload, in bytes. Required. S3 binds it into the signature and
   * Google Cloud Storage signs it as a content length range of that size; Azure Blob cannot bind it:
   * check the `size` that `stat()` reports after the upload.
   */
  contentLength: number
}

/**
 * Optional capability implemented by drivers that can mint short-lived signed URLs (object stores:
 * S3/R2/OSS/COS, GCS, Azure Blob). It lets a client upload straight to storage and download private
 * objects without proxying bytes through the app. Local/agnostic code should feature-detect with
 * {@link supportsSignedUrls} rather than assume a driver implements it.
 */
export interface SignedUrlCapable {
  /**
   * Mint a short-lived signed URL to **download** `path`.
   *
   * @param path - The object path (relative to the disk root/bucket).
   * @param options - Expiry and response-header overrides.
   * @returns The signed download URL.
   */
  temporaryUrl: (path: string, options?: TemporaryUrlOptions) => Promise<string>

  /**
   * Mint a short-lived signed target to **upload** to `path` (direct-to-storage).
   *
   * @param path - The destination object path (relative to the disk root/bucket).
   * @param options - Expiry, and the content type and length of the upload, both required. A driver binds
   * them where the provider can: S3 and Google Cloud Storage both, Azure Blob neither.
   * @returns The signed upload target (url, method, required headers, expiry).
   */
  temporaryUploadUrl: (path: string, options: TemporaryUploadUrlOptions) => Promise<SignedUpload>
}

/**
 * Whether a {@link FileSystem} driver also implements {@link SignedUrlCapable}.
 *
 * @param driver - The storage driver.
 * @returns True when the driver can mint signed URLs.
 */
export function supportsSignedUrls (driver: FileSystem): driver is FileSystem & SignedUrlCapable {
  return typeof (driver as Partial<SignedUrlCapable>).temporaryUrl === 'function' &&
    typeof (driver as Partial<SignedUrlCapable>).temporaryUploadUrl === 'function'
}

import { getString } from '@stone-js/env'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'
import { NodeHttp } from '@stone-js/node-http-adapter'

// From @aws-sdk/client-s3 3.729, the signed upload URL carries a checksum of an empty body, which
// S3 does not accept for a real file. Ask the SDK to compute a checksum only when an operation
// requires one. A value you set yourself wins. Delete this line once the S3 driver no longer adds it.
process.env.AWS_REQUEST_CHECKSUM_CALCULATION ??= 'WHEN_REQUIRED'

// Only for an S3-compatible store (Cloudflare R2, MinIO, DigitalOcean Spaces...). Leave it unset for AWS S3.
const endpoint = getString('UPLOADS_ENDPOINT', '')

/**
 * Application
 *
 * @CloudFile declares one S3 disk and binds it as `fileSystem`. Credentials are not here: the AWS SDK
 * finds them in its default chain (environment variables, shared config, an IAM role).
 */
@Routing()
@CloudFile({
  driver: 's3',
  bucket: getString('UPLOADS_BUCKET', 'uploads'),
  region: getString('AWS_REGION', 'eu-west-3'),
  ...(endpoint === '' ? {} : { endpoint, forcePathStyle: true })
})
@NodeHttp({ default: true })
@StoneApp({ name: 'SignedUrlUploads' })
export class Application {}

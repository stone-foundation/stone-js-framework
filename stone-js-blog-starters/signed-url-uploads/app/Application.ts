import { getString } from '@stone-js/env'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'
import { NodeHttp } from '@stone-js/node-http-adapter'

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

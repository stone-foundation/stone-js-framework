import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/cloud-file'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { CloudFile } from '@stone-js/cloud-file'

@CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3' })
@StoneApp({ name: 'app' })
export class Application {}
`

const IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])

// Then configure it. defineConfig takes a function (or an object carrying \`configure\`):
// handed a bare { filesystem: ... } fragment it silently configures nothing.
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.filesystem', {
    default: 's3',
    disks: [
      { name: 's3', driver: 's3', bucket: 'uploads', region: 'eu-west-3' },
      { name: 'r2', driver: 's3', bucket: 'assets', endpoint: 'https://<acct>.r2.cloudflarestorage.com' }
    ]
  })
})
`

const SIGN_DECL = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { SignedUrlCapable } from '@stone-js/filesystem'
import { EventHandler, Post } from '@stone-js/router'

@EventHandler('/uploads')
export class UploadController {
  private readonly fileSystem: SignedUrlCapable

  constructor ({ fileSystem }: { fileSystem: SignedUrlCapable }) { this.fileSystem = fileSystem }

  @Post('/sign')
  async sign (event: IncomingHttpEvent) {
    // hand the client a short-lived PUT target
    return await this.fileSystem.temporaryUploadUrl(\`avatars/\${event.get('id')}.png\`, {
      contentType: 'image/png',
      expiresIn: 600
    })
  }
}
`

const SIGN_IMP = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { SignedUrlCapable } from '@stone-js/filesystem'
import { defineEventHandler, defineRoutes } from '@stone-js/router'

export class UploadController {
  private readonly fileSystem: SignedUrlCapable

  constructor ({ fileSystem }: { fileSystem: SignedUrlCapable }) { this.fileSystem = fileSystem }

  async sign (event: IncomingHttpEvent) {
    // hand the client a short-lived PUT target
    return await this.fileSystem.temporaryUploadUrl(\`avatars/\${event.get('id')}.png\`, {
      contentType: 'image/png',
      expiresIn: 600
    })
  }
}

export const routes = defineRoutes([{
  path: '/uploads/sign',
  method: 'POST',
  handler: defineEventHandler(UploadController, { isClass: true, action: 'sign' })
}])
`

const CLIENT_DECL = `
import { S3Client } from '@aws-sdk/client-s3'
import { StoneApp } from '@stone-js/core'
import { CloudFile } from '@stone-js/cloud-file'

const s3 = new S3Client({
  region: 'eu-west-3',
  maxAttempts: 5,                            // yours: built once, tuned, shared
  requestChecksumCalculation: 'WHEN_REQUIRED'   // so a signed upload URL carries no checksum
})

@CloudFile({ driver: 's3', bucket: 'uploads', client: s3 })
@StoneApp({ name: 'app' })
export class Application {}
`

const CLIENT_IMP = `
import { S3Client } from '@aws-sdk/client-s3'
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '@stone-js/cloud-file'

const s3 = new S3Client({
  region: 'eu-west-3',
  maxAttempts: 5,                            // yours: built once, tuned, shared
  requestChecksumCalculation: 'WHEN_REQUIRED'   // so a signed upload URL carries no checksum
})

export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.filesystem', {
    default: 's3',
    disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
  })
})
`

/**
 * Extensions: Cloud File (storage).
 */
@Page(PATH, { layout: 'docs' })
export class CloudFile implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Cloud File',
      description: 'Cloud storage on the agnostic filesystem contract: S3 and S3-compatible drivers, injected as fileSystem, with signed URLs for direct-to-cloud uploads.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Cloud File' />
        <Lead>
          Your domain talks to one agnostic storage contract, never to a cloud SDK.
          <code> @stone-js/cloud-file</code> supplies the cloud drivers, S3 (and every S3-compatible
          store: R2, MinIO, Spaces, OSS, COS), Google Cloud Storage and Azure Blob, and wires them
          into the container, so switching or mixing backends is configuration, not code.
        </Lead>

        <H2>Install</H2>
        <p>The provider SDK is never bundled: install the module, then the SDK for the store you use.</p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/cloud-file

# then the SDK for your provider:
npm i @aws-sdk/client-s3 @aws-sdk/s3-request-presigner   # S3 / R2 / MinIO / Spaces / OSS / COS
npm i @google-cloud/storage                              # Google Cloud Storage
npm i @azure/storage-blob                                # Azure Blob`}</Code>

        <H2>Enable it</H2>
        <Principle
          principle={
            <p>
              Code that depends on a concrete backend is welded to it. Depend on the capability, a
              file store, and the backend becomes a deployment choice.
            </p>
          }
          incarnation={
            <p>
              Every driver implements the same <code>FileSystem</code> contract from
              <code> @stone-js/filesystem</code>. The provider registers them lazily (the SDK is only
              constructed when a disk is first used) and injects the default disk as
              <code> fileSystem</code>.
            </p>
          }
        />
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Inject the store</H3>
        <p>
          The default disk is injected as <code>fileSystem</code>; the multi-disk manager as
          <code> storage</code>.
        </p>
        <Code file='app/UploadService.ts'>{`export class UploadService {
  constructor ({ fileSystem }) { this.fileSystem = fileSystem }   // the default disk

  async save (path, bytes) {
    await this.fileSystem.put(path, bytes)              // same API on local, S3, R2, ...
    return await this.fileSystem.url(path)
  }
}`}</Code>

        <H2>Signed URLs: upload straight to the cloud</H2>
        <p>
          Large files should not travel through your function. Issue a short-lived signed URL and let
          the client <code>PUT</code> the bytes straight to the bucket; your handler only ever sees
          metadata.
        </p>
        <CodeTabs file='app/UploadController.ts' decl={SIGN_DECL} imp={SIGN_IMP} />
        <p>
          The URL carries no <code>x-amz-checksum-*</code> parameter: nothing in it ties the upload
          to a checksum computed before the file exists. That holds for the client the driver
          builds; a client you supply signs as you configured it, see{' '}
          <a href='#use-a-client-you-already-built'>Use a client you already built</a>.
        </p>
        <p>
          For a private download, mint a temporary read URL: <code>fileSystem.temporaryUrl(path, {'{'} expiresIn: 60 {'}'})</code>.
          Feature-detect with <code>supportsSignedUrls(disk)</code> from <code>@stone-js/filesystem</code>
          before calling, since the local driver has no signed URLs.
        </p>

        <H2>Drivers</H2>
        <PropsTable nameHeader='driver' rows={[
          { name: 's3', type: '@aws-sdk/client-s3', desc: 'Amazon S3 + S3-compatible: Cloudflare R2, MinIO (forcePathStyle), DigitalOcean Spaces, Alibaba OSS, Tencent COS (set endpoint).' },
          { name: 'gcs', type: '@google-cloud/storage', desc: 'Google Cloud Storage. Signed v4 upload/download URLs.' },
          { name: 'azure', type: '@azure/storage-blob', desc: 'Azure Blob Storage. SAS upload/download URLs (needs accountName + accountKey).' },
          { name: 'local', type: 'built-in', desc: 'From @stone-js/filesystem; the default disk. No signed URLs.' }
        ]} />

        <H3>Use a client you already built</H3>
        <p>
          By default a driver imports its SDK on first use and builds its own client from the options
          of the disk. An application that already holds a client (built once at start, tuned with its
          own retries or tracing, or running where the SDK is already loaded, as on AWS Lambda) hands
          it over as <code>client</code>, and the driver builds none.
        </p>
        <CodeTabs file='app/Application.ts' decl={CLIENT_DECL} imp={CLIENT_IMP} />
        <p>
          A signed upload URL is signed as the client is configured. In current versions of
          <code> @aws-sdk/client-s3</code> a client checksums every request body by default
          (<code>requestChecksumCalculation: 'WHEN_SUPPORTED'</code>), and the signed <code>PUT</code> URL
          it makes then carries the checksum of an empty body, <code>x-amz-checksum-crc32=AAAAAA==</code>,
          which no real upload matches. The client the driver builds asks for
          <code> 'WHEN_REQUIRED'</code> and its URLs carry none; a client you supply keeps your choice,
          so give it <code>requestChecksumCalculation: 'WHEN_REQUIRED'</code> if you sign upload URLs
          with it, as above.
        </p>
        <PropsTable nameHeader='driver' rows={[
          { name: 's3', type: 'S3Client', desc: <>From <code>@aws-sdk/client-s3</code>. Without a client: built from <code>region</code>, <code>endpoint</code>, <code>forcePathStyle</code> and <code>credentials</code>.</> },
          { name: 'gcs', type: 'Storage', desc: <>From <code>@google-cloud/storage</code>. Without a client: built from <code>projectId</code>, <code>keyFilename</code> and <code>credentials</code>.</> },
          { name: 'azure', type: 'BlobServiceClient', desc: <>From <code>@azure/storage-blob</code>. Without a client: built from <code>connectionString</code>, or from <code>accountName</code> and <code>accountKey</code>.</> }
        ]} />
        <p>
          <strong>A client you supply is left entirely alone.</strong> The driver never reconfigures it
          and never closes it: whoever opened it closes it. The options that only existed to build a
          client (<code>credentials</code>, <code>connectionString</code>...) are not used. What it
          spares you depends on the SDK:
        </p>
        <ul>
          <li><strong>GCS</strong>: the driver never imports <code>@google-cloud/storage</code>.</li>
          <li><strong>S3</strong>: the driver still loads <code>@aws-sdk/client-s3</code> for the command classes a client is sent, which costs nothing where your application has loaded it to build the client. Signed URLs take their region and credentials from your client.</li>
          <li><strong>Azure</strong>: reading and writing never import <code>@azure/storage-blob</code>. Signed URLs still need <code>accountName</code> and <code>accountKey</code> on the disk, since the SDK does not hand a client's key back.</li>
        </ul>

        <Callout kind='note' title='S3-compatible in one line'>
          Point the S3 driver at any S3-compatible endpoint with <code>endpoint</code> (and
          <code> forcePathStyle: true</code> for MinIO). Everything else is identical, so one driver
          covers most of the market.
        </Callout>

        <SeeAlso links={[
          { title: 'Filesystem & storage', path: '/docs/essentials/filesystem' },
          { title: 'Service container & DI', path: '/docs/foundations/container' },
          { title: 'Service providers', path: '/docs/foundations/providers' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

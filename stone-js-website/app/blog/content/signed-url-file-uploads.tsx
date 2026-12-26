import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'signed-url-file-uploads'

/**
 * Blog: Direct-to-cloud file uploads with signed URLs (storage architecture).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class SignedUrlFileUploads implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          A user drops a 2 GB video into your form. If those bytes travel through your API, they cross
          your infrastructure twice, a request stays open for minutes, and the body cap of the
          serverless platform you wanted to run on can reject the upload before your code even starts.
          The fix is to never let the file touch your API: the client uploads straight to storage, and
          your API only deals in permissions and pointers.
        </p>

        <h2>Do not proxy the bytes</h2>
        <p>
          The instinct is to accept the upload on a route and forward it to storage. That instinct is
          the problem. Your API becomes a pipe: it buffers or streams the whole file, its memory and
          timeout budgets are set by the largest thing anyone uploads, and on FaaS or the edge the
          request body cap can reject the upload before your code runs.
        </p>
        <p>
          Signed URLs take your API out of the data path. The client asks your API for permission, your
          API hands back a short-lived URL that lets its holder write one object, and the client sends
          the bytes straight to cloud storage. Your API only ever sees small JSON. It also never sees
          the file, so it has to check afterwards that what landed in the bucket is what the client
          announced. That check is the second half of the recipe.
        </p>

        <Diagram
          height={260}
          caption='The bytes go client to cloud, directly (the dashed path). Your API signs the permission, then checks and records the pointer. It never carries the file.'
          nodes={[
            { label: 'Client', sub: 'has a large file', kind: 'client' },
            { label: 'Your API', sub: 'signs · verifies', kind: 'domain' },
            { label: 'Cloud storage', sub: 'short-lived URL', kind: 'ghost' },
            { label: 'Metadata store', sub: 'the pointer, not the bytes', kind: 'store' }
          ]}
          edges={[
            { from: 0, to: 1, flow: true, label: 'ask · confirm' },
            { from: 0, to: 2, dashed: true, dir: 'to', curve: -96, label: 'bytes · direct PUT' },
            { from: 1, to: 3, flow: true, curve: 46, label: 'save the pointer' }
          ]}
        />

        <h2>Two small endpoints</h2>
        <p>
          The whole flow is two ordinary handlers on one controller. The first checks what the client
          announces and signs a URL for one new object, valid for five minutes. The second runs after
          the upload and records the file only once the bucket confirms it. Neither ever reads the
          file.
        </p>
        <Code file='app/UploadController.ts'>{`import { EventHandler, Post } from '@stone-js/router'
import { Files, FileRecord } from './Files'
import { BadRequestError, IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { FileSystem, SignedUpload, SignedUrlCapable, supportsSignedUrls } from '@stone-js/filesystem'

const MAX_BYTES = 2 * 1024 ** 3
const ALLOWED_TYPES = ['video/mp4', 'video/webm']

// The only shape of key /sign hands out: \`uploads/\` and a UUID, nothing the client picks.
const UPLOAD_KEY = /^uploads\\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

@EventHandler('/uploads')
export class UploadController {
  private readonly fileSystem: FileSystem
  private readonly files: Files

  constructor ({ fileSystem, files }: { fileSystem: FileSystem, files: Files }) {
    this.fileSystem = fileSystem   // the default disk, bound by @CloudFile
    this.files = files             // your metadata store
  }

  // 1. The client announces its file and gets a signed target for one new key.
  @Post('/sign')
  async sign (event: IncomingHttpEvent): Promise<SignedUpload & { key: string }> {
    const { contentType, size } = event.getBody<{ contentType: string, size: number }>({ contentType: '', size: 0 })

    if (!ALLOWED_TYPES.includes(contentType) || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
      throw new BadRequestError('Only MP4 or WebM files, up to 2 GB.')
    }

    const key = \`uploads/\${crypto.randomUUID()}\`   // chosen by the server, never by the client
    const target = await this.signer().temporaryUploadUrl(key, { contentType, contentLength: size, expiresIn: 300 })
    return { key, ...target }
  }

  // 2. After the direct upload the client reports the key. Trust the bucket, not the client.
  @Post('/complete')
  @JsonHttpResponse(201)
  async complete (event: IncomingHttpEvent): Promise<FileRecord> {
    const { key, title } = event.getBody<{ key: string, title: string }>({ key: '', title: '' })

    if (typeof key !== 'string' || !UPLOAD_KEY.test(key) || !(await this.fileSystem.exists(key))) {
      throw new BadRequestError('No such upload.')
    }

    const { size, mimeType } = await this.fileSystem.stat(key)
    if (size > MAX_BYTES || !ALLOWED_TYPES.includes(mimeType ?? '')) {
      await this.fileSystem.delete(key)   // do not keep what you refuse
      throw new BadRequestError('The uploaded file is not acceptable.')
    }

    return await this.files.save({ key, title, size, contentType: mimeType })
  }

  // The local disk cannot sign anything: that is a server misconfiguration (500), not a bad request.
  private signer (): FileSystem & SignedUrlCapable {
    if (!supportsSignedUrls(this.fileSystem)) {
      throw new Error('The default disk cannot sign URLs. Configure an s3, gcs or azure disk.')
    }
    return this.fileSystem
  }
}`}</Code>
        <p>
          <code>files</code> is a service of yours. Here it is a stub that stands for your database,
          registered under the alias the controller asks for:
        </p>
        <Code file='app/Files.ts'>{`import { Service } from '@stone-js/core'

export interface FileRecord { key: string, title: string, size: number, contentType?: string }

@Service({ alias: 'files' })
export class Files {
  async save (record: FileRecord): Promise<FileRecord> {
    // insert one row: the pointer, never the bytes
    return record
  }
}`}</Code>
        <p>
          The client does the upload itself. It takes the <code>url</code>, <code>method</code> and
          <code> headers</code> from the answer, sends the file there, then reports the
          <code> key</code> it was given:
        </p>
        <Code file='client/upload.ts'>{`export async function upload (file: File, title: string) {
  const json = { 'content-type': 'application/json' }

  const target = await (await fetch('/uploads/sign', {
    method: 'POST', headers: json, body: JSON.stringify({ contentType: file.type, size: file.size })
  })).json()

  // straight to the bucket: your API is not on this path
  const put = await fetch(target.url, { method: target.method, headers: target.headers, body: file })
  if (!put.ok) throw new Error(\`Upload failed with \${put.status}\`)

  return await (await fetch('/uploads/complete', {
    method: 'POST', headers: json, body: JSON.stringify({ key: target.key, title })
  })).json()
}`}</Code>
        <p>
          Three choices in the handlers are deliberate. The server picks the key, so a client cannot
          choose which object it overwrites. <code>contentLength</code> pins the size the client
          announced, as far as the provider allows (next section). And <code>/complete</code> asks the
          bucket instead of believing the client, and only for a key of the exact shape{' '}
          <code>/sign</code> hands out: a check on the prefix alone would let{' '}
          <code>uploads/../secrets/passwords</code> or any other object under <code>uploads/</code>{' '}
          through. Nothing in your API remembers the upload between the two calls: the object in the
          bucket is the state, and <code>/complete</code> reads it back. A refused request answers a
          plain <code>400</code>: the message of a <code>BadRequestError</code> goes to the log, not to
          the client. A bucket that cannot be read is not a bad request, so it answers <code>5xx</code>,
          and so does a disk that cannot sign.
        </p>

        <h2>What a signed URL grants</h2>
        <p>
          A signed URL is a bearer credential: whoever holds it can perform that one operation, on that
          one key, until it expires, with no other login. The lifetime is <code>expiresIn</code> seconds
          per call, or <code>signedUrlExpiresIn</code> on the disk; the default is 900. Nothing marks a
          URL as used, so inside its lifetime it can be used again, and each <code>PUT</code> replaces
          the object. Keep the lifetime as short as the upload needs, and do not log the URLs.
        </p>
        <p>
          What else the signature covers depends on the provider, and the drivers do not hide it. This
          is what each one signs when it is given a <code>contentType</code> and a
          <code> contentLength</code>:
        </p>
        <ul>
          <li><strong>S3 and S3-compatible.</strong> The method, the key and the expiry, plus the <code>Content-Length</code> header when you pass <code>contentLength</code>, so a body of another length no longer matches. The content type is returned in <code>headers</code> for the client to send, but it is not signed: the signed headers are <code>content-length</code> and <code>host</code>, so S3 does not enforce it.</li>
          <li><strong>Google Cloud Storage.</strong> The method, the key, the expiry and the <code>content-type</code> header when you pass <code>contentType</code>, so another type no longer matches. <code>contentLength</code> is ignored.</li>
          <li><strong>Azure Blob.</strong> A SAS with create and write permission (<code>sp=cw</code>) on one blob and an expiry. <code>contentType</code> is put in the SAS as a response header for reads (<code>rsct</code>), not as a rule on the upload, and <code>contentLength</code> is ignored. The client must send the <code>x-ms-blob-type</code> header the driver returns.</li>
        </ul>
        <p>
          So the portable rule is: the signature limits who can write where, and for how long; your
          <code> /complete</code> handler checks everything else. <code>stat</code> returns the size the
          bucket holds and the content type it recorded, which comes from the client's request. It does
          not look at the bytes: a file that says it is a video is still only a file that says it is a
          video.
        </p>

        <h2>Wire it once, in the blueprint</h2>
        <p>
          <code>@stone-js/cloud-file</code> makes the provider and the signing a blueprint concern
          instead of hand-written SDK glue, the same way the runtime is already an adapter concern.
          Install it with the SDK of the provider you use. The SDKs are optional peer dependencies: the
          module never bundles one and imports it on first use.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/cloud-file @stone-js/filesystem

npm i @aws-sdk/client-s3 @aws-sdk/s3-request-presigner   # S3 and S3-compatible
# or: npm i @google-cloud/storage                        # Google Cloud Storage
# or: npm i @azure/storage-blob                          # Azure Blob`}</Code>
        <p>
          Then declare one disk. The default filesystem is bound as <code>fileSystem</code>, which is
          the name the controller destructures:
        </p>
        <Code file='app/Application.ts'>{`import { getString } from '@stone-js/env'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { CloudFile } from '@stone-js/cloud-file'
import { NodeHttp } from '@stone-js/node-http-adapter'

// See the gotcha below: ask the AWS SDK for a checksum only when an operation requires one.
process.env.AWS_REQUEST_CHECKSUM_CALCULATION ??= 'WHEN_REQUIRED'

// Only for an S3-compatible store (R2, MinIO, Spaces...). Leave it unset for AWS S3.
const endpoint = getString('UPLOADS_ENDPOINT', '')

@Routing()
@CloudFile({
  driver: 's3',
  bucket: getString('UPLOADS_BUCKET', 'uploads'),
  region: getString('AWS_REGION', 'eu-west-3'),
  ...(endpoint === '' ? {} : { endpoint, forcePathStyle: true })
})
@NodeHttp({ default: true })
@StoneApp({ name: 'SignedUrlUploads' })
export class Application {}`}</Code>
        <p>
          Credentials come from the SDK's default chain (environment, role) unless you pass
          <code> credentials</code> on the disk. The <code>s3</code> driver also serves S3-compatible
          stores (Cloudflare R2, MinIO, DigitalOcean Spaces, Alibaba OSS, Tencent COS) through
          <code> endpoint</code>, with <code>forcePathStyle: true</code> where the store needs it;
          <code> gcs</code> and <code>azure</code> are the other two drivers. Moving between them is a
          disk definition, and the controller does not change. Signed URLs belong to these object-store
          drivers, not to the base filesystem contract (<code>put</code>, <code>get</code>,
          <code> exists</code>, <code>stat</code>, <code>url</code>...): a <code>local</code> disk has
          none, which is why the controller narrows the disk with <code>supportsSignedUrls</code>.
        </p>
        <p>
          One gotcha with recent AWS SDKs. From <code>@aws-sdk/client-s3</code> 3.729, the upload URL
          the S3 driver signs carries <code>x-amz-checksum-crc32=AAAAAA==</code>, the checksum of an
          empty body, and S3 holds a real upload to it and refuses it. Until the driver stops adding
          it, set <code>AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED</code>, as the first lines of{' '}
          <code>Application.ts</code> do, and the parameter is gone from the URL. This applies to the
          S3-compatible stores too.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>Decide who may ask.</strong> <code>/sign</code> grants write access to your bucket. Guard it like any write route, and put the caller's id in the key if files belong to users, so <code>/complete</code> can check it. See <StoneLink to='/docs/extensions/auth'>Auth</StoneLink>.</li>
          <li><strong>Cap a size.</strong> A signed <code>PUT</code> carries at most an exact length, and only the S3 driver binds it. That is why <code>/complete</code> measures the object, and deletes it when it is too big. It already exists by then.</li>
          <li><strong>Inspect the content.</strong> No type sniffing and no malware scan. Those belong to a step of yours after the upload.</li>
          <li><strong>Configure the bucket.</strong> A browser uploads to another origin, so the bucket needs a CORS rule that allows <code>PUT</code> and the <code>content-type</code> header from your site. That is set at the provider.</li>
          <li><strong>Split or resume.</strong> A signed target is one <code>PUT</code> per file. There is no multipart or resumable upload.</li>
          <li><strong>Clean up.</strong> The URL expires, but an object that was uploaded and never confirmed stays in the bucket. Expire a staging prefix with a lifecycle rule at the provider.</li>
          <li><strong>Notify you.</strong> The module does not listen to storage events. The client calling <code>/complete</code> is the signal.</li>
          <li><strong>Make a repeat harmless.</strong> Calling <code>/complete</code> twice for the same key saves two records. Make <code>save</code> idempotent on <code>key</code>.</li>
        </ul>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>No big-payload API.</strong> Your routes only carry small JSON, so they fit inside FaaS and edge body limits and modest timeouts.</li>
          <li><strong>Storage scales, your API does not have to.</strong> The bytes go straight to a service built for them; your API stays cheap and fast.</li>
          <li><strong>A short window, not a standing credential.</strong> The client holds a key to one object for minutes, and your API still decides what gets recorded.</li>
        </ul>

        <p>
          Sign narrowly, then verify against the bucket: that is the whole recipe. The{' '}
          <code>signed-url-uploads</code> starter below wires the same two endpoints on an S3 disk. It
          lists the AWS SDK packages as dependencies, so <code>npm install</code> is enough, and it
          reads the bucket from <code>UPLOADS_BUCKET</code>. Its tests boot the real application with
          the real S3 driver and presigner, and replace only the storage with a small S3 stand-in on a
          local port that checks the signature of the presigned <code>PUT</code>. No AWS account is
          involved. They show that a body of another length is refused by storage, that an{' '}
          <code>application/zip</code> body sent to a <code>video/mp4</code> target is stored anyway
          (the signature does not bind the type on S3) and that <code>/complete</code> then deletes it
          and answers <code>400</code>, and that keys the server never handed out are refused before
          the bucket is asked. To test the endpoints on a disk that cannot sign,{' '}
          <code>{'createTestApp({ bindings: { fileSystem } })'}</code> swaps the disk (see{' '}
          <StoneLink to='/docs/extensions/testing'>Testing</StoneLink>). The full option list is in{' '}
          <StoneLink to='/docs/extensions/cloud-file'>Cloud File</StoneLink>, the disk contract is in{' '}
          <StoneLink to='/docs/essentials/filesystem'>Filesystem &amp; storage</StoneLink>, and
          <StoneLink to='/docs/extensions/validation'> Validation</StoneLink> is the place to check the
          <code> title</code> before it reaches your store.
        </p>
      </ArticleLayout>
    )
  }
}

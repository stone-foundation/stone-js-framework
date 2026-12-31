import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { BadRequestError, httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { FakeS3 } from './support/FakeS3'
import { S3FileSystem } from '../src/drivers/S3FileSystem'
import { AzureBlobFileSystem } from '../src/drivers/AzureBlobFileSystem'

/**
 * A storage that fails to sign, or to answer, is a mistake in the deployment (a missing credential, a
 * bucket the application may not read), not in the request. The caller must get a `5xx` and no detail,
 * so that nobody retries a request that was never wrong and nothing about the configuration leaks.
 *
 * The documentation of this package says so, so this holds it to it: the real drivers, the real AWS
 * SDK and the real kernel answering real events. Nothing from `@stone-js/*` or the SDKs is mocked, no
 * cloud is reached (the bucket is a local server) and no credential is read from the machine.
 */

const credentials = { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fakefakefakefakefakefakefakefakefakefake' }

type Handler = (event: unknown) => Promise<unknown>

/** An application whose only handler is `handler`, answering through the real kernel and error handler. */
const bootAppWith = async (handler: Handler): Promise<Awaited<ReturnType<typeof createTestApp>>> => await createTestApp({
  envFile: false,
  modules: [httpCoreBlueprint],
  blueprint: { stone: { kernel: { eventHandler: handler } } } as any
})

/** What a browser sends: the application answers JSON when asked for JSON. */
const ask = async (app: Awaited<ReturnType<typeof createTestApp>>): Promise<any> => await app.send(makeIncomingHttpEvent({
  method: 'POST',
  url: '/uploads',
  headers: { accept: 'application/json' }
}))

describe('a signature that cannot be made answers a 5xx', () => {
  beforeEach(() => {
    // "No credential" has to mean none at all: not the developer's own, and no call to a metadata
    // service. Every source the SDK's default chain reads is emptied or pointed at nothing.
    vi.stubEnv('AWS_ACCESS_KEY_ID', undefined)
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', undefined)
    vi.stubEnv('AWS_SESSION_TOKEN', undefined)
    vi.stubEnv('AWS_PROFILE', undefined)
    vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true')
    vi.stubEnv('AWS_SHARED_CREDENTIALS_FILE', '/nonexistent/aws/credentials')
    vi.stubEnv('AWS_CONFIG_FILE', '/nonexistent/aws/config')
  })

  afterEach(() => { vi.unstubAllEnvs() })

  it('on S3 with no credential: 500, and the body says nothing about the cause', async () => {
    const disk = S3FileSystem.create({ bucket: 'uploads', region: 'eu-west-3' })
    const app = await bootAppWith(async () => jsonHttpResponse(await disk.temporaryUploadUrl('uploads/1', { contentType: 'video/mp4', contentLength: 5 }), 200))

    const response = await ask(app)

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ error: 'Internal Server Error' })
  })

  it('on Azure Blob with no account key: 500, and the body says nothing about the cause', async () => {
    const disk = AzureBlobFileSystem.create({ container: 'uploads', accountName: 'stoneacct' })
    const app = await bootAppWith(async () => jsonHttpResponse(await disk.temporaryUploadUrl('uploads/1', { contentType: 'video/mp4', contentLength: 5 }), 200))

    const response = await ask(app)

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ error: 'Internal Server Error' })
  })
})

describe('a bucket that cannot be read answers a 5xx, not "no such upload"', () => {
  const s3 = new FakeS3({ bucket: 'uploads', ...credentials })
  const denied: { server?: Server } = {}
  let healthy: string
  let forbidden: string

  beforeAll(async () => {
    healthy = await s3.listen()
    // A bucket the credential may not read: S3 answers 403 to every request, a missing key included.
    denied.server = createServer((_req, res) => { res.writeHead(403, { 'content-type': 'application/xml' }).end('<Error><Code>AccessDenied</Code></Error>') })
    await new Promise<void>((resolve) => denied.server?.listen(0, '127.0.0.1', resolve))
    forbidden = `http://127.0.0.1:${(denied.server?.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await s3.close()
    await new Promise<void>((resolve) => denied.server?.close(() => resolve()))
  })

  /** What an application does after a direct upload: ask the storage, and refuse what is not there. */
  const complete = (endpoint: string): Handler => {
    const disk = S3FileSystem.create({ bucket: 'uploads', region: 'eu-west-3', credentials, endpoint, forcePathStyle: true })
    return async () => {
      if (!(await disk.exists('uploads/1'))) { throw new BadRequestError('No such upload.') }
      return jsonHttpResponse({ stored: true }, 201)
    }
  }

  it('answers 400 for a key that is not in a readable bucket (the control: the two cases differ)', async () => {
    const response = await ask(await bootAppWith(complete(healthy)))

    expect(response.statusCode).toBe(400)
  })

  it('answers 500, not 400, for a bucket it may not read', async () => {
    const response = await ask(await bootAppWith(complete(forbidden)))

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ error: 'Internal Server Error' })
  })
})

import { FakeAzureBlob } from '../support/FakeAzureBlob'
import { AzureBlobFileSystem } from '../../src/drivers/AzureBlobFileSystem'

/**
 * What an Azure signed upload URL binds, and what it does not. The real driver, the real
 * `@azure/storage-blob` signing code and a real `PUT` over HTTP, against a service that checks a
 * service SAS the way Azure does (see `FakeAzureBlob`). Nothing from the SDK is mocked, and no Azure
 * account is involved.
 *
 * A service SAS names a blob, permissions and an expiry. It has no field that holds a client to a
 * request header, so the `Content-Type` and the size of an upload are the client's to choose: these
 * tests pin that, so that the documentation cannot promise otherwise without a test failing.
 */

const account = 'stoneacct'
const accountKey = Buffer.from('a-throwaway-account-key-of-32-by').toString('base64')
const azure = new FakeAzureBlob({ account, accountKey })
let blobEndpoint: string

beforeAll(async () => { blobEndpoint = await azure.listen() })
afterAll(async () => { await azure.close() })
beforeEach(() => {
  azure.blobs.clear()
  azure.calls.length = 0
  azure.now = () => Date.now()
})

const disk = (over: any = {}): AzureBlobFileSystem => AzureBlobFileSystem.create({
  container: 'uploads',
  accountName: account,
  accountKey,
  connectionString: `DefaultEndpointsProtocol=http;AccountName=${account};AccountKey=${accountKey};BlobEndpoint=${blobEndpoint};`,
  ...over
})

const video = Buffer.from('not really a video, but it says it is')

/** What a browser does with the answer of `temporaryUploadUrl()`: send the bytes to the signed URL. */
const upload = async (url: string, headers: Record<string, string>, body: Buffer = video): Promise<Response> =>
  await fetch(url, { method: 'PUT', headers, body: new Uint8Array(body) })

describe('AzureBlobFileSystem signed uploads', () => {
  it('stores an upload that sends the headers it was handed', async () => {
    const target = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5, expiresIn: 300 })

    expect(target.method).toBe('PUT')
    expect(target.expiresIn).toBe(300)
    expect(target.headers).toEqual({ 'x-ms-blob-type': 'BlockBlob', 'content-type': 'video/mp4' })

    const response = await upload(target.url, target.headers)

    expect(response.status).toBe(201)
    expect(azure.blobs.get('uploads/clips/1.mp4')).toEqual({ body: video, contentType: 'video/mp4' })
    expect(await disk().mimeType('clips/1.mp4')).toBe('video/mp4')
  })

  describe('what the signature binds', () => {
    it('grants create and write on that blob, and nothing to read', async () => {
      const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })
      const sas = new URL(url).searchParams

      expect(sas.get('sp')).toBe('cw')
      expect(sas.get('sr')).toBe('b')
      expect((await upload(url, { 'x-ms-blob-type': 'BlockBlob' })).status).toBe(201)
      expect((await fetch(url)).status).toBe(403)
    })

    it('binds the blob: the same SAS does not write another one', async () => {
      const { url, headers } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url.replace('clips/1.mp4', 'clips/2.mp4'), headers)).status).toBe(403)
      expect(azure.blobs.size).toBe(0)
    })

    it('binds the expiry', async () => {
      const { url, headers } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5, expiresIn: 60 })
      const sas = new URL(url).searchParams
      expect(Date.parse(sas.get('se') as string) - Date.now()).toBeLessThanOrEqual(60_000)

      // A longer expiry than the one signed.
      expect((await upload(url.replace(/se=[^&]+/, `se=${encodeURIComponent(new Date(Date.now() + 86_400_000).toISOString())}`), headers)).status).toBe(403)

      // The SAS grows old.
      azure.now = () => Date.now() + 61_000
      expect((await upload(url, headers)).status).toBe(403)
      expect(azure.blobs.size).toBe(0)
    })

    it('refuses a SAS signed with another key', async () => {
      const other = Buffer.from('another-throwaway-account-key-32').toString('base64')
      const { url, headers } = await disk({ accountKey: other }).temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url, headers)).status).toBe(403)
    })

    it('wants the blob type header the answer lists', async () => {
      const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url, { 'content-type': 'video/mp4' })).status).toBe(400)
    })
  })

  describe('what the signature does not bind: the application checks the blob afterwards', () => {
    it('lets the client store another content type than the one it asked a SAS for', async () => {
      const { url, headers } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      const response = await upload(url, { ...headers, 'content-type': 'application/zip' })

      // Azure takes the type the client sent. The SAS did not say otherwise, because it cannot.
      expect(response.status).toBe(201)
      expect(azure.blobs.get('uploads/clips/1.mp4')?.contentType).toBe('application/zip')
    })

    it('lets the client name no content type at all', async () => {
      const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url, { 'x-ms-blob-type': 'BlockBlob' })).status).toBe(201)
      expect(azure.blobs.get('uploads/clips/1.mp4')?.contentType).toBe('application/octet-stream')
    })

    it('lets the client set the type of the blob through x-ms-blob-content-type too', async () => {
      const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url, { 'x-ms-blob-type': 'BlockBlob', 'x-ms-blob-content-type': 'text/html' })).status).toBe(201)
      expect(azure.blobs.get('uploads/clips/1.mp4')?.contentType).toBe('text/html')
    })

    it('lets the client upload a body of another size than `contentLength`', async () => {
      const { url, headers } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect((await upload(url, headers, Buffer.alloc(4096))).status).toBe(201)
      expect(await disk().size('clips/1.mp4')).toBe(4096)
    })

    it('does not sign a content type into the upload SAS: that field only overrides a read response', async () => {
      const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      expect(new URL(url).searchParams.has('rsct')).toBe(false)
    })

    it('leaves the application able to find out, and refuse, what arrived', async () => {
      const target = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })
      await upload(target.url, { ...target.headers, 'content-type': 'application/zip' })

      // What a `/complete` endpoint does: read the type and the size from the storage, not from the client.
      const storage = disk()
      const { size, mimeType } = await storage.stat('clips/1.mp4')
      expect(mimeType).toBe('application/zip')
      expect(size).toBe(video.length)

      expect(await storage.delete('clips/1.mp4')).toBe(true)
      expect(await storage.exists('clips/1.mp4')).toBe(false)
    })
  })

  it('signs a download for a read, and may carry the response type it was asked for', async () => {
    await disk().put('clips/1.mp4', video)

    const url = await disk().temporaryUrl('clips/1.mp4', { responseContentType: 'video/mp4', responseContentDisposition: 'attachment' })
    const sas = new URL(url).searchParams

    expect(sas.get('sp')).toBe('r')
    expect(sas.get('rsct')).toBe('video/mp4')
    expect(sas.get('rscd')).toBe('attachment')
    expect((await fetch(url)).status).toBe(200)
    expect((await upload(url, { 'x-ms-blob-type': 'BlockBlob' })).status).toBe(403)
  })
})

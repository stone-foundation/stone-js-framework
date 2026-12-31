import { S3Client } from '@aws-sdk/client-s3'
import { FakeS3 } from '../support/FakeS3'
import { S3FileSystem } from '../../src/drivers/S3FileSystem'

/**
 * `temporaryUploadUrl()` promises that the content type is bound by the signature. These tests hold
 * it to that promise against a store that checks the signature the way S3 does (see `FakeS3`): the
 * real driver, the real AWS SDK and the real presigner, and a real `PUT` over HTTP. Nothing from the
 * SDK is mocked, and no AWS account is involved.
 */

const credentials = { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fakefakefakefakefakefakefakefakefakefake' }
const s3 = new FakeS3({ bucket: 'uploads', ...credentials })
let endpoint: string

beforeAll(async () => { endpoint = await s3.listen() })
afterAll(async () => { await s3.close() })
beforeEach(() => {
  s3.objects.clear()
  s3.puts.length = 0
  s3.now = () => Date.now()
})

const disk = (over: any = {}): S3FileSystem => S3FileSystem.create({
  bucket: 'uploads', region: 'eu-west-3', credentials, endpoint, forcePathStyle: true, ...over
})

const png = Buffer.from('the bytes of an avatar')

/** What a browser does with the answer of `temporaryUploadUrl()`: send the bytes to the signed URL. */
const upload = async (url: string, headers: Record<string, string>, body: Buffer = png): Promise<Response> =>
  await fetch(url, { method: 'PUT', headers, body: new Uint8Array(body) })

/** The names of the headers the URL signs. */
const signedHeaders = (url: string): string[] => (new URL(url).searchParams.get('X-Amz-SignedHeaders') ?? '').split(';')

describe('S3FileSystem signed uploads bind the content type', () => {
  it('stores an upload that sends the content type it was signed for, with the headers it was handed', async () => {
    const target = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })

    // The caller is told which header to send.
    expect(target.method).toBe('PUT')
    expect(target.headers).toEqual({ 'content-type': 'image/png' })
    expect(signedHeaders(target.url)).toContain('content-type')

    const response = await upload(target.url, target.headers)

    expect(response.status).toBe(200)
    expect(s3.objects.get('avatars/1.png')).toEqual({ body: png, type: 'image/png' })
  })

  it('refuses an upload that names another content type, and stores nothing', async () => {
    const { url } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'video/mp4' })

    const response = await upload(url, { 'content-type': 'application/zip' })

    expect(response.status).toBe(403)
    expect(await response.text()).toContain('SignatureDoesNotMatch')
    expect(s3.objects.size).toBe(0)
  })

  it('refuses an upload that names no content type at all', async () => {
    const { url } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'video/mp4' })

    const response = await upload(url, {})

    expect(response.status).toBe(403)
    expect(s3.objects.size).toBe(0)
  })

  it('binds the content type and the length together', async () => {
    const { url, headers } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', contentLength: png.length })

    expect(signedHeaders(url)).toEqual(expect.arrayContaining(['content-length', 'content-type', 'host']))
    expect((await upload(url, { 'content-type': 'application/zip' })).status).toBe(403)
    expect((await upload(url, headers, Buffer.from('a longer body than the one announced'))).status).toBe(403)
    expect(s3.objects.size).toBe(0)

    expect((await upload(url, headers)).status).toBe(200)
    expect(s3.objects.get('avatars/1.png')?.type).toBe('image/png')
  })

  it('binds the key and the expiry as well', async () => {
    const { url } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', expiresIn: 60 })

    // Another key: the path is part of what is signed.
    const other = url.replace('/avatars/1.png', '/avatars/2.png')
    expect((await upload(other, { 'content-type': 'image/png' })).status).toBe(403)

    // A longer expiry than the one signed.
    const longer = url.replace('X-Amz-Expires=60', 'X-Amz-Expires=604800')
    expect((await upload(longer, { 'content-type': 'image/png' })).status).toBe(403)

    // The URL grows old.
    s3.now = () => Date.now() + 61_000
    expect((await upload(url, { 'content-type': 'image/png' })).status).toBe(403)
    expect(s3.objects.size).toBe(0)
  })

  it('binds a content type that a client sends with a parameter, exactly as written', async () => {
    const { url, headers } = await disk().temporaryUploadUrl('notes/1.txt', { contentType: 'text/plain; charset=utf-8' })

    expect((await upload(url, { 'content-type': 'text/plain' })).status).toBe(403)
    expect((await upload(url, headers)).status).toBe(200)
    expect(s3.objects.get('notes/1.txt')?.type).toBe('text/plain; charset=utf-8')
  })

  it('signs the content type of an upload under the disk root, on an S3-compatible endpoint', async () => {
    const { url, headers } = await disk({ root: 'tenants/42' }).temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })

    expect(new URL(url).pathname).toBe('/uploads/tenants/42/avatars/1.png')
    expect((await upload(url, { 'content-type': 'application/zip' })).status).toBe(403)
    expect((await upload(url, headers)).status).toBe(200)
    expect(s3.objects.has('tenants/42/avatars/1.png')).toBe(true)
  })

  it('signs the content type with a client the application built, too', async () => {
    const client = new S3Client({ region: 'eu-west-3', endpoint, forcePathStyle: true, credentials, requestChecksumCalculation: 'WHEN_REQUIRED' })

    const { url, headers } = await disk({ client }).temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })

    expect((await upload(url, { 'content-type': 'application/zip' })).status).toBe(403)
    expect((await upload(url, headers)).status).toBe(200)
  })

  it('does not tell a store to hold a content type it was never given', async () => {
    const { url, headers } = await disk().temporaryUploadUrl('blobs/1.bin')

    // Nothing to bind: no header is signed and none is asked of the client, so the store takes
    // whatever type the client sends. An application that cares gives a `contentType`.
    expect(headers).toEqual({})
    expect(signedHeaders(url)).not.toContain('content-type')
    expect((await upload(url, { 'content-type': 'application/zip' })).status).toBe(200)
    expect(s3.objects.get('blobs/1.bin')?.type).toBe('application/zip')
  })
})

describe('the store the tests run against checks signatures like S3 does', () => {
  it('refuses a URL signed with another secret', async () => {
    const { url } = await disk({ credentials: { ...credentials, secretAccessKey: 'anothersecretanothersecretanothersecret00' } })
      .temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })

    expect((await upload(url, { 'content-type': 'image/png' })).status).toBe(403)
  })

  it('refuses a URL for another access key', async () => {
    const { url } = await disk({ credentials: { ...credentials, accessKeyId: 'AKIAOTHEROTHEROTHER00' } })
      .temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })

    expect((await upload(url, { 'content-type': 'image/png' })).status).toBe(403)
  })

  it('does not look at a header the URL did not sign', async () => {
    const { url } = await disk().temporaryUploadUrl('blobs/1.bin', { contentType: 'image/png' })

    // `x-extra` is not part of what was signed, so the store does not care what a client adds.
    expect((await upload(url, { 'content-type': 'image/png', 'x-extra': 'anything' })).status).toBe(200)
  })

  it('answers HEAD and DELETE, and refuses what it does not know', async () => {
    const { url } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'image/png' })
    await upload(url, { 'content-type': 'image/png' })

    expect(await disk().exists('avatars/1.png')).toBe(true)
    expect(await disk().mimeType('avatars/1.png')).toBe('image/png')
    expect(await disk().delete('avatars/1.png')).toBe(true)
    expect(await disk().exists('avatars/1.png')).toBe(false)
    expect((await fetch(url, { method: 'POST', body: new Uint8Array(png) })).status).toBe(405)
  })
})

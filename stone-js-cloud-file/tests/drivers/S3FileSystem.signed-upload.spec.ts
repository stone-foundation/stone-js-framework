import { crc32 } from 'node:zlib'
import { S3Client } from '@aws-sdk/client-s3'
import { S3FileSystem } from '../../src/drivers/S3FileSystem'

/**
 * The real SDK and the real presigner, with nothing mocked: a signed URL is computed offline, from
 * the client's configuration and a pair of throwaway credentials, so what these tests read is the
 * URL a browser would be handed.
 */

const credentials = { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fakefakefakefakefakefakefakefakefakefake' }

const disk = (over: any = {}): S3FileSystem => S3FileSystem.create({ bucket: 'uploads', region: 'eu-west-3', credentials, ...over })

/** The query parameters of a signed URL that speak of a checksum, whatever their case. */
const checksumParams = (url: string): string[] => [...new URL(url).searchParams.keys()].filter((name) => /checksum/i.test(name))

/** The `x-amz-checksum-crc32` value S3 compares against what it receives: base64 of the big-endian CRC32. */
const crc32Of = (body: Buffer): string => {
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body))
  return sum.toString('base64')
}

/**
 * The one rule of S3 that matters here: a checksum announced in the signed URL is the checksum of
 * the body, so a body that does not match it is refused. The signature covers the query string, so
 * a client cannot drop the parameter to get around it.
 */
const s3AcceptsUpload = (url: string, body: Buffer): boolean => {
  const announced = new URL(url).searchParams.get('x-amz-checksum-crc32')
  return announced === null || announced === crc32Of(body)
}

describe('S3FileSystem signed uploads', () => {
  it.each([
    ['the type and the length', {}, { contentType: 'image/png', contentLength: 12 }],
    ['an expiry too', {}, { contentType: 'image/png', contentLength: 12, expiresIn: 120 }],
    ['an S3-compatible endpoint', { endpoint: 'http://localhost:9000', forcePathStyle: true }, { contentType: 'image/png', contentLength: 12 }]
  ])('promises no checksum of its own (%s)', async (_label, diskOptions, uploadOptions) => {
    const { url } = await disk(diskOptions).temporaryUploadUrl('avatars/1.png', uploadOptions)

    // The client has not chosen a body yet, so the URL cannot say what its checksum is.
    expect(checksumParams(url)).toEqual([])
    expect(new URL(url).searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('accepts the content a client then uploads', async () => {
    const { url, method } = await disk().temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', contentLength: 5 })

    expect(method).toBe('PUT')
    expect(s3AcceptsUpload(url, Buffer.from('the bytes of an avatar'))).toBe(true)
    expect(s3AcceptsUpload(url, Buffer.alloc(0))).toBe(true)
  })

  it('leaves a client the application built exactly as the application configured it', async () => {
    // The application deliberately keeps the SDK default: it uploads through the SDK, where a
    // computed checksum is wanted. That is its client and its choice.
    const client = new S3Client({ region: 'ap-south-1', credentials, requestChecksumCalculation: 'WHEN_SUPPORTED' })

    const { url } = await disk({ client }).temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', contentLength: 5 })

    expect(await client.config.requestChecksumCalculation()).toBe('WHEN_SUPPORTED')
    expect(new URL(url).searchParams.get('X-Amz-Credential')).toContain('/ap-south-1/')
    expect(checksumParams(url).length).toBeGreaterThan(0)
  })

  it('signs an upload with no checksum when the application client is built to', async () => {
    const client = new S3Client({ region: 'ap-south-1', credentials, requestChecksumCalculation: 'WHEN_REQUIRED' })

    const { url } = await disk({ client }).temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', contentLength: 5 })

    expect(checksumParams(url)).toEqual([])
    expect(s3AcceptsUpload(url, Buffer.from('the bytes of an avatar'))).toBe(true)
  })
})

import { generateKeyPairSync } from 'node:crypto'
import { Storage } from '@google-cloud/storage'
import { S3Client } from '@aws-sdk/client-s3'
import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob'
import { CloudFileError } from '../src/errors/CloudFileError'
import { S3FileSystem } from '../src/drivers/S3FileSystem'
import { GcsFileSystem } from '../src/drivers/GcsFileSystem'
import { AzureBlobFileSystem } from '../src/drivers/AzureBlobFileSystem'

/**
 * A signed upload URL says what it will accept.
 *
 * A URL signed with no type and no size is an open door: whoever holds it uploads anything, of any size,
 * until it expires. `temporaryUploadUrl()` therefore refuses to sign without the `contentType` and the
 * `contentLength` the upload will carry, on every driver, so that code written for one storage keeps its
 * guarantees on another. What each provider then binds into the signature is its own (see the README):
 * S3 both, Google Cloud Storage both (the size as a content length range), Azure Blob neither.
 *
 * Each driver is built the way an application builds it, with its own `client`, and the SDKs are the real
 * ones: a signed URL is computed offline.
 */

const accountKey = Buffer.from('an-account-key-of-no-value-at-all').toString('base64')
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
})

/** The three drivers, each on the client the application gave it. */
const disks: Array<[string, () => { disk: any, client: any }]> = [
  ['s3', () => {
    const client = new S3Client({ region: 'eu-west-3', credentials: { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fakefakefakefakefakefakefakefakefakefake' }, requestChecksumCalculation: 'WHEN_REQUIRED' })
    return { client, disk: S3FileSystem.create({ bucket: 'uploads', client }) }
  }],
  ['gcs', () => {
    const client = new Storage({ projectId: 'a-project', credentials: { client_email: 'signer@a-project.iam.gserviceaccount.com', private_key: privateKey } })
    return { client, disk: GcsFileSystem.create({ bucket: 'uploads', client }) }
  }],
  ['azure', () => {
    const client = new BlobServiceClient('http://127.0.0.1:10000/devstoreaccount1', new StorageSharedKeyCredential('devstoreaccount1', accountKey))
    return { client, disk: AzureBlobFileSystem.create({ container: 'uploads', client, accountName: 'devstoreaccount1', accountKey }) }
  }]
]

describe.each(disks)('a signed upload on %s', (_name, build) => {
  it.each([
    ['nothing', undefined],
    ['no options', {}],
    ['only a type', { contentType: 'image/png' }],
    ['only a size', { contentLength: 1024 }],
    ['an empty type', { contentType: '', contentLength: 1024 }],
    ['a type that is not text', { contentType: 42, contentLength: 1024 }],
    ['a negative size', { contentType: 'image/png', contentLength: -1 }],
    ['a size that is not whole', { contentType: 'image/png', contentLength: 1.5 }],
    ['a size that is not a number', { contentType: 'image/png', contentLength: '1024' }],
    ['a size that is not finite', { contentType: 'image/png', contentLength: Infinity }]
  ])('is refused with %s, and says what to declare', async (_label, options) => {
    const { disk } = build()

    const refusal = disk.temporaryUploadUrl('avatars/1.png', options as any)

    await expect(refusal).rejects.toBeInstanceOf(CloudFileError)
    await expect(refusal).rejects.toThrow(/contentType/)
    await expect(refusal).rejects.toThrow(/contentLength/)
    await expect(refusal).rejects.toThrow(/anything of any size/)
  })

  it('names what it was given, so the fix is in the message', async () => {
    const { disk } = build()

    await expect(disk.temporaryUploadUrl('a.png', { contentType: 'image/png' } as any)).rejects.toThrow(/contentType "image\/png"/)
    await expect(disk.temporaryUploadUrl('a.png', { contentType: 'image/png' } as any)).rejects.toThrow(/contentLength undefined/)
  })

  it('is signed when it is told the type and the size, and asks the client for the type', async () => {
    const { disk } = build()

    const { url, method, headers, expiresIn } = await disk.temporaryUploadUrl('avatars/1.png', { contentType: 'image/png', contentLength: 1024, expiresIn: 120 })

    expect(method).toBe('PUT')
    expect(expiresIn).toBe(120)
    expect(headers['content-type']).toBe('image/png')
    expect(new URL(url).pathname).toMatch(/avatars\/1\.png$/)
  })

  it('accepts a size of zero: an empty file is a file', async () => {
    const { disk } = build()

    await expect(disk.temporaryUploadUrl('empty.txt', { contentType: 'text/plain', contentLength: 0 })).resolves.toMatchObject({ method: 'PUT' })
  })
})

describe('what a provider binds of a declared upload', () => {
  const signedHeaders = (url: string): string[] => (new URL(url).searchParams.get('X-Goog-SignedHeaders') ?? '').split(';')

  it('google cloud storage signs the size as a content length range of exactly that size', async () => {
    const { disk } = disks[1][1]()

    const { url, headers } = await disk.temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

    expect(headers).toEqual({ 'content-type': 'video/mp4', 'x-goog-content-length-range': '5,5' })
    expect(signedHeaders(url)).toEqual(['content-type', 'host', 'x-goog-content-length-range'])
  })

  it('azure asks for the type, and cannot bind either: the application reads stat() after the upload', async () => {
    const { disk } = disks[2][1]()

    const { url, headers } = await disk.temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

    expect(headers).toEqual({ 'x-ms-blob-type': 'BlockBlob', 'content-type': 'video/mp4' })
    expect([...new URL(url).searchParams.keys()]).not.toContain('sct')
  })

  it('s3 signs the type and the size', async () => {
    const { disk } = disks[0][1]()

    const { url, headers } = await disk.temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

    expect(headers).toEqual({ 'content-type': 'video/mp4' })
    expect((new URL(url).searchParams.get('X-Amz-SignedHeaders') ?? '').split(';')).toEqual(['content-length', 'content-type', 'host'])
  })
})

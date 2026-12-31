import { generateKeyPairSync } from 'node:crypto'
import { GcsFileSystem } from '../../src/drivers/GcsFileSystem'

/**
 * What a Google Cloud Storage signed upload URL binds. The real driver and the real
 * `@google-cloud/storage` signing code, with a throwaway service-account key: a V4 signed URL is
 * computed offline, and `X-Goog-SignedHeaders` lists the headers whose value the signature holds the
 * client to. Only that is observed here: no Google Cloud Storage is reached.
 */

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
})

const disk = (): GcsFileSystem => GcsFileSystem.create({
  bucket: 'uploads',
  projectId: 'a-project',
  credentials: { client_email: 'signer@a-project.iam.gserviceaccount.com', private_key: privateKey }
})

const signedHeaders = (url: string): string[] => (new URL(url).searchParams.get('X-Goog-SignedHeaders') ?? '').split(';')

describe('GcsFileSystem signed uploads', () => {
  it('signs the content type it is given, and asks the client to send it', async () => {
    const { url, method, headers, expiresIn } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', expiresIn: 300 })

    expect(method).toBe('PUT')
    expect(headers).toEqual({ 'content-type': 'video/mp4' })
    expect(expiresIn).toBe(300)
    expect(signedHeaders(url)).toEqual(['content-type', 'host'])
    expect(new URL(url).searchParams.get('X-Goog-Expires')).toBe('300')
    expect(new URL(url).pathname).toBe('/uploads/clips/1.mp4')
  })

  it('signs no type when none is given', async () => {
    const { url, headers } = await disk().temporaryUploadUrl('clips/1.bin')

    expect(headers).toEqual({})
    expect(signedHeaders(url)).toEqual(['host'])
  })

  it('does not bind the size: `contentLength` is not used', async () => {
    const { url } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

    expect(signedHeaders(url)).not.toContain('content-length')
    expect(signedHeaders(url)).toEqual(['content-type', 'host'])
  })
})

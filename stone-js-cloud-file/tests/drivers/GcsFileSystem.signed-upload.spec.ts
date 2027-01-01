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
    const { url, method, headers, expiresIn } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5, expiresIn: 300 })

    expect(method).toBe('PUT')
    expect(headers['content-type']).toBe('video/mp4')
    expect(expiresIn).toBe(300)
    expect(signedHeaders(url)).toContain('content-type')
    expect(new URL(url).searchParams.get('X-Goog-Expires')).toBe('300')
    expect(new URL(url).pathname).toBe('/uploads/clips/1.mp4')
  })

  it('signs the size as a content length range of exactly that size', async () => {
    const { url, headers } = await disk().temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

    // Google Cloud Storage enforces `x-goog-content-length-range` on the upload when it is signed, and
    // the client has to send it: it is in the headers it is handed.
    expect(headers['x-goog-content-length-range']).toBe('5,5')
    expect(signedHeaders(url)).toEqual(['content-type', 'host', 'x-goog-content-length-range'])
  })

  it('signs the size an empty file has', async () => {
    const { headers } = await disk().temporaryUploadUrl('clips/empty', { contentType: 'text/plain', contentLength: 0 })

    expect(headers['x-goog-content-length-range']).toBe('0,0')
  })
})

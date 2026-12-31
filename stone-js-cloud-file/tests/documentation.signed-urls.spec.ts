import { readFileSync } from 'node:fs'
import { generateKeyPairSync } from 'node:crypto'
import { FakeAzureBlob } from './support/FakeAzureBlob'
import { GcsFileSystem } from '../src/drivers/GcsFileSystem'
import { S3FileSystem } from '../src/drivers/S3FileSystem'
import { AzureBlobFileSystem } from '../src/drivers/AzureBlobFileSystem'

/**
 * The README's table "What an upload URL binds", read from the file and held to what the drivers do:
 * a cell that says a value is signed must match a signed header, and a cell that says it is not bound
 * must match an upload that storage accepts. The README cannot promise more than the drivers sign
 * without this failing.
 */

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf-8')

interface Row { contentType: boolean, size: boolean }

/** The rows of the table, by driver: does the README say the content type, and the size, are signed? */
const rows = (): Record<string, Row> => {
  const section = readme.split(/^#{2,3} /m).find((part) => part.startsWith('What an upload URL binds\n')) as string
  const table: Record<string, Row> = {}
  for (const line of section.split('\n').filter((text) => /^\| `(s3|gcs|azure)`/.test(text))) {
    const cells = line.split('|').map((cell) => cell.trim())
    const bound = (cell: string): boolean => cell.startsWith('**signed**')
    table[cells[1].match(/`(\w+)`/)?.[1] as string] = { contentType: bound(cells[4]), size: bound(cells[5]) }
  }
  return table
}

const signedBy = (url: string, param: string): string[] => (new URL(url).searchParams.get(param) ?? '').split(';')

describe('README: what an upload URL binds', () => {
  it('has one row for each of the three drivers', () => {
    expect(Object.keys(rows()).sort()).toEqual(['azure', 'gcs', 's3'])
  })

  it('says of S3 what its signed headers say', async () => {
    const credentials = { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fakefakefakefakefakefakefakefakefakefake' }
    const { url } = await S3FileSystem.create({ bucket: 'uploads', region: 'eu-west-3', credentials })
      .temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })
    const signed = signedBy(url, 'X-Amz-SignedHeaders')

    expect(rows().s3).toEqual({ contentType: signed.includes('content-type'), size: signed.includes('content-length') })
  })

  it('says of Google Cloud Storage what its signed headers say', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })
    const { url } = await GcsFileSystem.create({ bucket: 'uploads', projectId: 'p', credentials: { client_email: 'signer@p.iam.gserviceaccount.com', private_key: privateKey } })
      .temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })
    const signed = signedBy(url, 'X-Goog-SignedHeaders')

    // Google Cloud Storage binds a size as a range, in its own header: `x-goog-content-length-range`.
    expect(rows().gcs).toEqual({ contentType: signed.includes('content-type'), size: signed.includes('x-goog-content-length-range') })
  })

  it('says of Azure what a service that checks the SAS accepts', async () => {
    const accountKey = Buffer.from('a-throwaway-account-key-of-32-by').toString('base64')
    const azure = new FakeAzureBlob({ account: 'stoneacct', accountKey })
    const endpoint = await azure.listen()
    try {
      const { url, headers } = await AzureBlobFileSystem.create({
        container: 'uploads',
        accountName: 'stoneacct',
        accountKey,
        connectionString: `DefaultEndpointsProtocol=http;AccountName=stoneacct;AccountKey=${accountKey};BlobEndpoint=${endpoint};`
      }).temporaryUploadUrl('clips/1.mp4', { contentType: 'video/mp4', contentLength: 5 })

      const other = await fetch(url, { method: 'PUT', headers: { ...headers, 'content-type': 'application/zip' }, body: new Uint8Array(4096) })

      // Accepted: neither the type nor the size held the client to anything.
      expect(other.status).toBe(201)
      expect(rows().azure).toEqual({ contentType: false, size: false })
    } finally {
      await azure.close()
    }
  })
})

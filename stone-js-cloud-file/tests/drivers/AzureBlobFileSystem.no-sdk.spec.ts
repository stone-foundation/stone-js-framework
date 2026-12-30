import { AzureBlobFileSystem } from '../../src/drivers/AzureBlobFileSystem'
import { CloudFileError } from '../../src/errors/CloudFileError'

vi.mock('@azure/storage-blob', () => { throw new Error('Cannot find module @azure/storage-blob') })

describe('AzureBlobFileSystem without @azure/storage-blob', () => {
  it('throws a helpful CloudFileError instructing to install the SDK', async () => {
    await expect(AzureBlobFileSystem.create({ container: 'c', connectionString: 'x' }).exists('a')).rejects.toThrow(/@azure\/storage-blob/)
  })

  it('does not need it to read and write when the application supplies its own client, only to sign', async () => {
    const client = { getContainerClient: () => ({ getBlockBlobClient: () => ({ exists: async () => true, url: 'https://a.blob/c/a' }) }) }
    const disk = AzureBlobFileSystem.create({ container: 'c', client, accountName: 'a', accountKey: 'k' } as any)

    await expect(disk.exists('a')).resolves.toBe(true)
    await expect(disk.temporaryUrl('a')).rejects.toThrow(/@azure\/storage-blob/)
  })
})

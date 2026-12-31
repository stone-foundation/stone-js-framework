import { S3FileSystem } from '../../src/drivers/S3FileSystem'
import { CloudFileError } from '../../src/errors/CloudFileError'

// Simulate the optional SDK not being installed: the dynamic import rejects.
vi.mock('@aws-sdk/client-s3', () => { throw new Error('Cannot find module @aws-sdk/client-s3') })

describe('S3FileSystem without @aws-sdk/client-s3', () => {
  it('throws a helpful CloudFileError instructing to install the SDK', async () => {
    await expect(S3FileSystem.create({ bucket: 'b' }).exists('a.txt')).rejects.toThrow(/@aws-sdk\/client-s3/)
    await expect(S3FileSystem.create({ bucket: 'b' }).exists('a.txt')).rejects.toThrow(CloudFileError)
  })

  it('still asks for it when the application supplies its own client: the SDK is where the commands are', async () => {
    // A client takes commands, and the command classes are the SDK's. The one that built the client
    // has the SDK loaded already, so this import costs nothing there; here it is plainly missing.
    const client = { send: vi.fn() }

    await expect(S3FileSystem.create({ bucket: 'b', client } as any).exists('a.txt')).rejects.toThrow(/@aws-sdk\/client-s3/)
    expect(client.send).not.toHaveBeenCalled()
  })
})

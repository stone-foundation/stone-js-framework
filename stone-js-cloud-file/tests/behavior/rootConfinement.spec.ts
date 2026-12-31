import { CloudFileError } from '../../src/errors/CloudFileError'
import { GcsFileSystem } from '../../src/drivers/GcsFileSystem'
import { S3FileSystem } from '../../src/drivers/S3FileSystem'
import { AzureBlobFileSystem } from '../../src/drivers/AzureBlobFileSystem'

/**
 * A disk with a `root` is how an application shares one bucket between tenants: `tenants/acme` and
 * `tenants/other` are two disks over the same bucket. The `FileSystem` contract says a driver MUST
 * confine access to that root. A path the application takes from a request (`?file=...`) must not be
 * able to leave it.
 *
 * Each driver below runs against a client of the application's own (the documented `client`
 * option) that does nothing but remember which key it was asked for. The thing under test is the
 * key the driver builds, so what the test checks is "was the store asked about a key outside the
 * root", never a mock call count.
 */
interface Rig {
  disk: any
  /** Every key, or listing prefix, the store was asked about. */
  addressed: string[]
}

const s3 = (root: string): Rig => {
  const addressed: string[] = []
  const client = {
    send: async (command: any): Promise<any> => {
      const { Key, Prefix, CopySource } = command.input
      for (const asked of [Key, Prefix, CopySource]) { if (asked !== undefined) { addressed.push(String(asked)) } }
      return { ContentLength: 0, Body: { transformToByteArray: async () => new Uint8Array() }, Contents: [], IsTruncated: false }
    }
  }
  return { disk: S3FileSystem.create({ bucket: 'shared', root, client }), addressed }
}

const gcs = (root: string): Rig => {
  const addressed: string[] = []
  const file = (name: string): any => {
    addressed.push(name)
    return {
      name,
      exists: async () => [true],
      download: async () => [Buffer.alloc(0)],
      save: async () => undefined,
      delete: async () => undefined,
      copy: async () => undefined,
      getMetadata: async () => [{ size: '0' }],
      createReadStream: () => { throw new Error('not reached') },
      createWriteStream: () => { throw new Error('not reached') }
    }
  }
  const client = { bucket: () => ({ file, getFiles: async ({ prefix }: any) => { addressed.push(prefix); return [[]] } }) }
  return { disk: GcsFileSystem.create({ bucket: 'shared', root, client }), addressed }
}

const azure = (root: string): Rig => {
  const addressed: string[] = []
  const blob = (name: string): any => {
    addressed.push(name)
    return {
      url: `https://account.blob.core.windows.net/shared/${name}`,
      exists: async () => true,
      uploadData: async () => undefined,
      downloadToBuffer: async () => Buffer.alloc(0),
      deleteIfExists: async () => ({ succeeded: true }),
      getProperties: async () => ({ contentLength: 0 }),
      syncCopyFromURL: async () => undefined,
      beginCopyFromURL: async () => ({ pollUntilDone: async () => undefined })
    }
  }
  const client = {
    getContainerClient: () => ({
      getBlockBlobClient: blob,
      listBlobsFlat: async function * ({ prefix }: any) { addressed.push(prefix) }
    })
  }
  return { disk: AzureBlobFileSystem.create({ container: 'shared', root, client }), addressed }
}

const drivers: Array<[string, (root: string) => Rig]> = [['S3', s3], ['GCS', gcs], ['Azure Blob', azure]]

// Paths a request could carry. Each one names, or can be made to name, something under
// `tenants/other` or above the bucket root, through a disk rooted at `tenants/acme`.
const hostile = [
  '../other/secret.txt',
  '/../other/secret.txt',
  '..',
  'a/../../other/secret.txt',
  'a/b/../../../other/secret.txt',
  'docs/..',
  'nul\0byte.txt'
]

describe.each(drivers)('%s keeps a disk inside its root', (_name, build) => {
  it.each(hostile)('refuses %j before the store is asked about it', async (path) => {
    const { disk, addressed } = build('tenants/acme')

    const attempts: Array<() => Promise<unknown>> = [
      async () => await disk.exists(path),
      async () => await disk.get(path),
      async () => await disk.put(path, 'x'),
      async () => await disk.delete(path),
      async () => await disk.stat(path),
      async () => await disk.url(path),
      async () => await disk.files(path),
      async () => await disk.copy(path, 'copy.txt'),
      async () => await disk.copy('own.txt', path),
      async () => await disk.move(path, 'moved.txt')
    ]

    for (const attempt of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(CloudFileError)
    }
    // The one key the store may see is the honest source of `copy('own.txt', path)`: the destination is
    // refused, so nothing is copied. A key built from the hostile path must never reach the store.
    expect(addressed.filter((key) => key !== 'tenants/acme/own.txt')).toEqual([])
  })

  it('says why, without leaving the path out of the message', async () => {
    const { disk } = build('tenants/acme')

    await expect(disk.get('../other/secret.txt')).rejects.toThrow('Path "../other/secret.txt" is not allowed: it leaves the storage root, or holds a NUL byte.')
  })

  it('keeps every honest path under the root, whatever it looks like', async () => {
    const { disk, addressed } = build('tenants/acme')

    // Dots that are not a `..` segment, doubled and leading slashes, and a `.` segment: all stay put.
    await disk.exists('avatars/1.png')
    await disk.exists('/leading/slash.txt')
    await disk.exists('..hidden/..file..')
    await disk.exists('a..b/c')
    await disk.exists('./current.txt')

    expect(addressed).toEqual([
      'tenants/acme/avatars/1.png',
      'tenants/acme/leading/slash.txt',
      'tenants/acme/..hidden/..file..',
      'tenants/acme/a..b/c',
      'tenants/acme/./current.txt'
    ])
  })

  it('refuses the same paths on a disk with no root, where the bucket is the root', async () => {
    const { disk, addressed } = build('')

    await expect(disk.get('../escape.txt')).rejects.toBeInstanceOf(CloudFileError)
    await disk.exists('fine.txt')

    expect(addressed).toEqual(['fine.txt'])
  })
})

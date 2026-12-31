import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob'
import type { AzureBlobFileSystem as AzureDriver } from '../../src/drivers/AzureBlobFileSystem'

/**
 * What the driver does with the SDK: how many times it was loaded, and how many service clients it
 * built. The SDK itself is the real one; `freshDriver` wraps it to count.
 */
const h = vi.hoisted(() => ({ loaded: vi.fn(), built: vi.fn() }))

/**
 * The driver, loaded afresh against a counted SDK, so that "was the SDK imported" is answered per
 * test and not per file. A service client built from a connection string is counted at the factory
 * the driver calls; one built with `new` is counted at the constructor.
 */
async function freshDriver (over: any): Promise<AzureDriver> {
  vi.resetModules()
  vi.doMock('@azure/storage-blob', async (importOriginal) => {
    const actual: any = await importOriginal()
    h.loaded()
    return {
      ...actual,
      BlobServiceClient: class extends actual.BlobServiceClient {
        constructor (...args: any[]) {
          super(...args)
          h.built(...args)
        }

        static fromConnectionString (...args: any[]): any {
          h.built(...args)
          return actual.BlobServiceClient.fromConnectionString(...args)
        }
      }
    }
  })
  const { AzureBlobFileSystem } = await import('../../src/drivers/AzureBlobFileSystem')
  return AzureBlobFileSystem.create({ container: 'media', ...over })
}

/**
 * A storage account, in memory: the one thing standing in for Azure itself. It keeps what is
 * uploaded and answers the block-blob and container handles the way the SDK's do.
 */
function serviceOf (blobs: Map<string, Buffer>, containers: string[]): any {
  const blob = (name: string): any => ({
    url: `https://app-account.blob.core.windows.net/media/${name}`,
    exists: async () => blobs.has(name),
    uploadData: async (data: Buffer) => { blobs.set(name, Buffer.from(data)) },
    downloadToBuffer: async () => blobs.get(name),
    deleteIfExists: async () => ({ succeeded: blobs.delete(name) })
  })
  return {
    getContainerClient: (name: string) => {
      containers.push(name)
      return {
        getBlockBlobClient: blob,
        listBlobsFlat: async function * ({ prefix }: any) {
          for (const key of blobs.keys()) { if (key.startsWith(prefix)) { yield { name: key } } }
        }
      }
    }
  }
}

/**
 * The client an application hands over. It answers `getContainerClient` and, to prove the driver
 * leaves it alone, records every property read from it and refuses any write.
 */
function appClient (blobs = new Map<string, Buffer>()): { client: any, touched: Set<PropertyKey>, containers: string[] } {
  const touched = new Set<PropertyKey>()
  const containers: string[] = []
  const client = new Proxy(serviceOf(blobs, containers), {
    get (t, key, receiver) { touched.add(key); return Reflect.get(t, key, receiver) },
    set () { throw new Error('the driver wrote to the application client') },
    defineProperty () { throw new Error('the driver reconfigured the application client') },
    deleteProperty () { throw new Error('the driver deleted from the application client') }
  })
  return { client, touched, containers }
}

const accountKey = Buffer.from('an-account-key-of-no-value-at-all').toString('base64')

describe('AzureBlobFileSystem with a client the application built', () => {
  beforeEach(() => {
    h.loaded.mockClear()
    h.built.mockClear()
  })

  it('does every operation through that client, and never loads the SDK', async () => {
    const blobs = new Map<string, Buffer>()
    const { client, containers } = appClient(blobs)
    const disk = await freshDriver({ client, root: 'files', connectionString: 'ignored', accountName: 'ignored', accountKey: 'ignored' })

    await disk.put('avatars/1.png', Buffer.from('png-bytes'))
    expect([...blobs.keys()]).toEqual(['files/avatars/1.png'])
    expect((await disk.get('avatars/1.png')).toString()).toBe('png-bytes')
    expect(await disk.exists('avatars/1.png')).toBe(true)
    expect(await disk.exists('avatars/2.png')).toBe(false)
    expect(await disk.files('avatars')).toEqual(['avatars/1.png'])
    await disk.copy('avatars/1.png', 'avatars/2.png')
    expect(await disk.url('avatars/2.png')).toBe('https://app-account.blob.core.windows.net/media/files/avatars/2.png')
    expect(await disk.delete('avatars/1.png')).toBe(true)
    expect([...blobs.keys()]).toEqual(['files/avatars/2.png'])

    // The client was asked for the disk's container, and the SDK was not so much as imported.
    expect(new Set(containers)).toEqual(new Set(['media']))
    expect(h.loaded).not.toHaveBeenCalled()
    expect(h.built).not.toHaveBeenCalled()
  })

  it('needs no connection string and no account: the client is the connection', async () => {
    const { client } = appClient()

    await expect((await freshDriver({ client })).put('a.txt', 'x')).resolves.toBeUndefined()
  })

  it('leaves the client entirely alone: it reads `getContainerClient` and nothing else', async () => {
    const { client, touched } = appClient()
    const disk = await freshDriver({ client })

    await disk.put('a.txt', 'x')
    await disk.get('a.txt')
    await disk.move('a.txt', 'b.txt')
    await disk.files()

    // `then` is the promise machinery looking at what an async function returned, not the driver.
    touched.delete('then')
    expect([...touched]).toEqual(['getContainerClient'])
  })

  it('signs a URL on the application client\'s blob, with the account the disk names', async () => {
    // A real service client, pointed somewhere the disk's own options would never build.
    const own = new BlobServiceClient('http://127.0.0.1:10000/devstoreaccount1', new StorageSharedKeyCredential('devstoreaccount1', accountKey))
    h.built.mockClear()

    const disk = await freshDriver({ client: own, accountName: 'devstoreaccount1', accountKey })

    const download = new URL(await disk.temporaryUrl('a.png', { expiresIn: 60 }))
    const upload = (await disk.temporaryUploadUrl('a.png', { contentType: 'image/png', contentLength: 5, expiresIn: 120 }))

    expect(download.origin + download.pathname).toBe('http://127.0.0.1:10000/devstoreaccount1/media/a.png')
    expect(download.searchParams.get('sp')).toBe('r')
    expect(download.searchParams.get('sig')).toBeTruthy()
    expect(new URL(upload.url).origin + new URL(upload.url).pathname).toBe('http://127.0.0.1:10000/devstoreaccount1/media/a.png')
    expect(new URL(upload.url).searchParams.get('sp')).toBe('cw')
    // Signing is the one thing that needs the SDK's helpers; building a client is not.
    expect(h.loaded).toHaveBeenCalledTimes(1)
    expect(h.built).not.toHaveBeenCalled()
  })

  it('still asks for the account key to sign, since the SDK does not hand a client\'s key back', async () => {
    const { client } = appClient()

    await expect((await freshDriver({ client })).temporaryUrl('a.png')).rejects.toThrow(/accountName.*accountKey/)
  })

  it('treats a null client as no client at all', async () => {
    const disk = await freshDriver({ client: null, connectionString: 'UseDevelopmentStorage=true' })

    expect(await disk.url('a.png')).toContain('/media/a.png')
    expect(h.loaded).toHaveBeenCalledTimes(1)
    expect(h.built).toHaveBeenCalledTimes(1)
  })
})

describe('AzureBlobFileSystem without a client', () => {
  beforeEach(() => {
    h.loaded.mockClear()
    h.built.mockClear()
  })

  it('imports the SDK and builds its own service client, once, from the disk options', async () => {
    const disk = await freshDriver({ accountName: 'disk-account', accountKey })

    expect(await disk.url('a.png')).toBe('https://disk-account.blob.core.windows.net/media/a.png')
    await disk.url('b.png')

    expect(h.loaded).toHaveBeenCalledTimes(1)
    expect(h.built).toHaveBeenCalledTimes(1)
    expect(h.built.mock.calls[0][0]).toBe('https://disk-account.blob.core.windows.net')
  })

  it('still says what is missing when it has neither a client nor credentials', async () => {
    const disk = await freshDriver({})

    await expect(disk.url('a.png')).rejects.toThrow(/connectionString.*accountName/)
  })
})

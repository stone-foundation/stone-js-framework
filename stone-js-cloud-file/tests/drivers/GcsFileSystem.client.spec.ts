import { generateKeyPairSync } from 'node:crypto'
import { Storage } from '@google-cloud/storage'
import type { GcsFileSystem as GcsDriver } from '../../src/drivers/GcsFileSystem'

/**
 * What the driver does with the SDK: how many times it was loaded, and how many `Storage` it built.
 * The SDK itself is the real one; `freshDriver` wraps it to count.
 */
const h = vi.hoisted(() => ({ loaded: vi.fn(), constructed: vi.fn() }))

/**
 * The driver, loaded afresh against a counted SDK, so that "was the SDK imported" is answered per
 * test and not per file. `Storage` is left real: signing is local arithmetic, and the one place a
 * real client is worth having.
 */
async function freshDriver (over: any): Promise<GcsDriver> {
  vi.resetModules()
  vi.doMock('@google-cloud/storage', async (importOriginal) => {
    const actual: any = await importOriginal()
    h.loaded()
    return {
      ...actual,
      Storage: class extends actual.Storage {
        constructor (...args: any[]) {
          super(...args)
          h.constructed(...args)
        }
      }
    }
  })
  const { GcsFileSystem } = await import('../../src/drivers/GcsFileSystem')
  return GcsFileSystem.create({ bucket: 'my-bucket', ...over })
}

/**
 * A bucket, in memory: the one thing standing in for Google Cloud Storage. It keeps what is saved
 * and answers `exists`, `download`, `delete`, `getFiles`... the way the SDK's handles do.
 */
function bucketOf (objects: Map<string, Buffer>): any {
  const file = (name: string): any => ({
    exists: async () => [objects.has(name)],
    download: async () => [objects.get(name)],
    save: async (content: Buffer | string) => { objects.set(name, Buffer.from(content)) },
    delete: async () => { objects.delete(name) },
    copy: async (target: any) => { objects.set(target.name, objects.get(name) as Buffer) },
    getMetadata: async () => [{ size: String(objects.get(name)?.length ?? 0) }],
    name
  })
  return {
    file,
    getFiles: async ({ prefix, delimiter }: any) => [[...objects.keys()]
      .filter((key) => key.startsWith(prefix) && (delimiter === undefined || !key.slice(prefix.length).includes('/')))
      .map((name) => ({ name }))]
  }
}

/**
 * The client an application hands over. It answers `bucket()` and, to prove the driver leaves it
 * alone, records every property read from it and refuses any write.
 */
function appClient (objects = new Map<string, Buffer>()): { client: any, touched: Set<PropertyKey>, buckets: string[] } {
  const touched = new Set<PropertyKey>()
  const buckets: string[] = []
  const target = { bucket: (name: string): any => { buckets.push(name); return bucketOf(objects) } }
  const client = new Proxy(target, {
    get (t, key, receiver) { touched.add(key); return Reflect.get(t, key, receiver) },
    set () { throw new Error('the driver wrote to the application client') },
    defineProperty () { throw new Error('the driver reconfigured the application client') },
    deleteProperty () { throw new Error('the driver deleted from the application client') }
  })
  return { client, touched, buckets }
}

/** A service-account key, generated here: signing needs a key, and no key is worth committing. */
const serviceAccount = (email: string): { client_email: string, private_key: string } => ({
  client_email: email,
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
})

// A safety net, not part of the scenario: a client the driver builds for itself, which is what these
// tests exist to catch, must have nowhere to go but a closed local port.
beforeAll(() => {
  vi.stubEnv('STORAGE_EMULATOR_HOST', 'http://127.0.0.1:9')
  vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '')
})

afterAll(() => { vi.unstubAllEnvs() })

describe('GcsFileSystem with a client the application built', () => {
  beforeEach(() => {
    h.loaded.mockClear()
    h.constructed.mockClear()
  })

  it('does every operation through that client, and never loads the SDK', async () => {
    const objects = new Map<string, Buffer>()
    const { client, buckets } = appClient(objects)
    const disk = await freshDriver({ client, root: 'media', projectId: 'ignored', keyFilename: '/nowhere.json' })

    await disk.put('avatars/1.png', Buffer.from('png-bytes'))
    expect([...objects.keys()]).toEqual(['media/avatars/1.png'])
    expect((await disk.get('avatars/1.png')).toString()).toBe('png-bytes')
    expect(await disk.exists('avatars/1.png')).toBe(true)
    expect(await disk.exists('avatars/2.png')).toBe(false)
    expect(await disk.files('avatars')).toEqual(['avatars/1.png'])
    await disk.copy('avatars/1.png', 'avatars/2.png')
    expect(await disk.size('avatars/2.png')).toBe(9)
    expect(await disk.delete('avatars/1.png')).toBe(true)
    expect([...objects.keys()]).toEqual(['media/avatars/2.png'])

    // The client was asked for the disk's bucket, and the SDK was not so much as imported.
    expect(new Set(buckets)).toEqual(new Set(['my-bucket']))
    expect(h.loaded).not.toHaveBeenCalled()
    expect(h.constructed).not.toHaveBeenCalled()
  })

  it('leaves the client entirely alone: it reads `bucket` and nothing else', async () => {
    const { client, touched } = appClient()
    const disk = await freshDriver({ client })

    await disk.put('a.txt', 'x')
    await disk.get('a.txt')
    await disk.move('a.txt', 'b.txt')
    await disk.files()

    // `then` is the promise machinery looking at what an async function returned, not the driver.
    touched.delete('then')
    expect([...touched]).toEqual(['bucket'])
  })

  it('signs with the application client, not with the credentials on the disk', async () => {
    const own = new Storage({ projectId: 'app-project', credentials: serviceAccount('app@app-project.iam.gserviceaccount.com') })
    h.constructed.mockClear()

    const disk = await freshDriver({
      client: own,
      projectId: 'disk-project',
      credentials: serviceAccount('disk@disk-project.iam.gserviceaccount.com')
    })

    const download = new URL(await disk.temporaryUrl('a.png', { expiresIn: 60 }))
    const upload = new URL((await disk.temporaryUploadUrl('a.png', { contentType: 'image/png', contentLength: 5, expiresIn: 120 })).url)

    for (const url of [download, upload]) {
      expect(url.pathname).toBe('/my-bucket/a.png')
      expect(decodeURIComponent(url.searchParams.get('X-Goog-Credential') ?? '')).toMatch(/^app@app-project\.iam\.gserviceaccount\.com\//)
    }
    expect(h.constructed).not.toHaveBeenCalled()
  })

  it('treats a null client as no client at all', async () => {
    const disk = await freshDriver({ client: null, projectId: 'disk-project', credentials: serviceAccount('disk@disk-project.iam.gserviceaccount.com') })

    await disk.temporaryUrl('a.png')

    expect(h.loaded).toHaveBeenCalledTimes(1)
    expect(h.constructed).toHaveBeenCalledTimes(1)
  })
})

describe('GcsFileSystem without a client', () => {
  beforeEach(() => {
    h.loaded.mockClear()
    h.constructed.mockClear()
  })

  it('imports the SDK and builds its own client, once, from the disk options', async () => {
    const credentials = serviceAccount('disk@disk-project.iam.gserviceaccount.com')
    const disk = await freshDriver({ projectId: 'disk-project', credentials })

    const url = new URL(await disk.temporaryUrl('a.png', { expiresIn: 60 }))
    await disk.temporaryUrl('b.png')

    expect(h.loaded).toHaveBeenCalledTimes(1)
    expect(h.constructed).toHaveBeenCalledTimes(1)
    expect(h.constructed).toHaveBeenCalledWith({ projectId: 'disk-project', keyFilename: undefined, credentials })
    expect(decodeURIComponent(url.searchParams.get('X-Goog-Credential') ?? '')).toMatch(/^disk@disk-project\.iam\.gserviceaccount\.com\//)
  })
})

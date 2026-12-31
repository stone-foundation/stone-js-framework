import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { S3FileSystem } from '../../src/drivers/S3FileSystem'

/**
 * The real SDK, with one change: every `S3Client` it constructs is counted, and a client the driver
 * builds answers through `ownSend`, so nothing here reaches for a network. The command classes the
 * driver sends are the SDK's own.
 */
const h = vi.hoisted(() => ({ constructed: vi.fn(), ownSend: vi.fn() }))

vi.mock('@aws-sdk/client-s3', async (importOriginal) => {
  const actual: any = await importOriginal()
  return {
    ...actual,
    S3Client: class extends actual.S3Client {
      constructor (...args: any[]) {
        super(...args)
        h.constructed(...args)
      }

      async send (command: any): Promise<any> { return await h.ownSend(command) }
    }
  }
})

/**
 * What a bucket does, in memory: the one thing standing in for S3 itself. It answers the commands
 * the SDK defines, the way S3 does, including a 404 for a key that is not there.
 */
function bucketOf (objects = new Map<string, Buffer>()): { objects: Map<string, Buffer>, answer: (command: any) => Promise<any> } {
  const answer = async (command: any): Promise<any> => {
    const { Key, Body, Prefix, Delimiter } = command.input

    if (command instanceof PutObjectCommand) { objects.set(Key, Buffer.from(Body)); return {} }

    if (command instanceof GetObjectCommand || command instanceof HeadObjectCommand) {
      const body = objects.get(Key)
      if (body === undefined) { throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }) }
      return { ContentLength: body.length, Body: { transformToByteArray: async () => new Uint8Array(body) } }
    }

    if (command instanceof DeleteObjectCommand) { objects.delete(Key); return {} }

    if (command instanceof CopyObjectCommand) {
      const source = objects.get(String(command.input.CopySource).split('/').slice(1).join('/'))
      if (source === undefined) { throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' }) }
      objects.set(Key, source)
      return {}
    }

    if (command instanceof ListObjectsV2Command) {
      const keys = [...objects.keys()].filter((key) => key.startsWith(Prefix) && (Delimiter === undefined || !key.slice(Prefix.length).includes('/')))
      return { Contents: keys.map((key) => ({ Key: key })), IsTruncated: false }
    }

    throw new Error(`unexpected command ${String(command?.constructor?.name)}`)
  }

  return { objects, answer }
}

/**
 * The client an application hands over: it answers `send` and, to prove the driver leaves it alone,
 * records every property read from it and refuses any write. A client the driver reached into
 * (`config`, `destroy`, `middlewareStack`...) would show up in `touched`.
 */
function appClient (answer: (command: any) => Promise<any>): { client: any, touched: Set<PropertyKey>, sent: any[], destroy: ReturnType<typeof vi.fn> } {
  const touched = new Set<PropertyKey>()
  const sent: any[] = []
  const destroy = vi.fn()
  const target = { destroy, send: async (command: any): Promise<any> => { sent.push(command); return await answer(command) } }
  const client = new Proxy(target, {
    get (t, key, receiver) { touched.add(key); return Reflect.get(t, key, receiver) },
    set () { throw new Error('the driver wrote to the application client') },
    defineProperty () { throw new Error('the driver reconfigured the application client') },
    deleteProperty () { throw new Error('the driver deleted from the application client') }
  })
  return { client, touched, sent, destroy }
}

const driver = (over: any = {}): S3FileSystem => S3FileSystem.create({ bucket: 'my-bucket', ...over })

describe('S3FileSystem with a client the application built', () => {
  beforeEach(() => {
    h.constructed.mockClear()
    h.ownSend.mockReset()
  })

  it('does every operation through that client, and builds none of its own', async () => {
    const { objects, answer } = bucketOf()
    const { client, sent } = appClient(answer)
    const disk = driver({ client, root: 'media', region: 'eu-west-3', endpoint: 'http://unreachable.invalid' })

    await disk.put('avatars/1.png', Buffer.from('png-bytes'))
    expect([...objects.keys()]).toEqual(['media/avatars/1.png'])
    expect((await disk.get('avatars/1.png')).toString()).toBe('png-bytes')
    expect(await disk.exists('avatars/1.png')).toBe(true)
    expect(await disk.exists('avatars/2.png')).toBe(false)
    expect(await disk.files('avatars')).toEqual(['avatars/1.png'])
    expect(await disk.delete('avatars/1.png')).toBe(true)
    expect(objects.size).toBe(0)

    // The SDK's own command classes went to the application's client, and nothing else did.
    expect(sent.every((command) => command.input.Bucket === 'my-bucket')).toBe(true)
    expect(sent.some((command) => command instanceof PutObjectCommand)).toBe(true)
    expect(h.constructed).not.toHaveBeenCalled()
    expect(h.ownSend).not.toHaveBeenCalled()
  })

  it('leaves the client entirely alone: it reads `send` and nothing else, and never closes it', async () => {
    const { answer } = bucketOf()
    const { client, touched, destroy } = appClient(answer)
    const disk = driver({ client })

    await disk.put('a.txt', 'x')
    await disk.get('a.txt')
    await disk.copy('a.txt', 'b.txt')
    await disk.move('b.txt', 'c.txt')
    await disk.stat('a.txt')
    await disk.files()

    // `then` is the promise machinery looking at what an async function returned, not the driver.
    touched.delete('then')
    expect([...touched]).toEqual(['send'])
    expect(destroy).not.toHaveBeenCalled()
  })

  it('uses the same client for every call, whichever disk instance asks', async () => {
    const { answer } = bucketOf()
    const { client, sent } = appClient(answer)

    // The container is rebuilt for each event, so a driver is built again each time; the client
    // the application made once is what every one of them reaches.
    await driver({ client }).put('a.txt', 'x')
    await driver({ client }).put('b.txt', 'y')

    expect(sent).toHaveLength(2)
    expect(h.constructed).not.toHaveBeenCalled()
  })

  it('signs with the application client, not with the options on the disk', async () => {
    const own = new S3Client({
      region: 'ap-south-1',
      credentials: { accessKeyId: 'AKIAAPPLICATION', secretAccessKey: 'application-secret' }
    })
    h.constructed.mockClear()

    const disk = driver({
      client: own,
      region: 'eu-west-3',
      credentials: { accessKeyId: 'AKIADISKOPTIONS', secretAccessKey: 'disk-secret' }
    })

    const download = new URL(await disk.temporaryUrl('a.png', { expiresIn: 60 }))
    const upload = new URL((await disk.temporaryUploadUrl('a.png', { contentType: 'image/png', contentLength: 5, expiresIn: 120 })).url)

    for (const [url, expires] of [[download, '60'], [upload, '120']] as const) {
      expect(url.searchParams.get('X-Amz-Credential')).toMatch(/^AKIAAPPLICATION\/\d{8}\/ap-south-1\/s3\/aws4_request$/)
      expect(url.searchParams.get('X-Amz-Expires')).toBe(expires)
    }
    expect(h.constructed).not.toHaveBeenCalled()
  })

  it('treats a null client as no client at all', async () => {
    h.ownSend.mockResolvedValue({})

    await driver({ client: null, region: 'eu-west-3' }).put('a.txt', 'x')

    expect(h.constructed).toHaveBeenCalledTimes(1)
    expect(h.ownSend).toHaveBeenCalledTimes(1)
  })
})

describe('S3FileSystem without a client', () => {
  beforeEach(() => {
    h.constructed.mockClear()
    h.ownSend.mockReset()
  })

  it('builds its own, once, from the disk options', async () => {
    h.ownSend.mockResolvedValue({})
    const credentials = { accessKeyId: 'AKIADISKOPTIONS', secretAccessKey: 'disk-secret' }
    const disk = driver({ region: 'eu-west-3', endpoint: 'http://localhost:9000', forcePathStyle: true, credentials })

    await disk.put('a.txt', 'x')
    await disk.put('b.txt', 'y')

    expect(h.constructed).toHaveBeenCalledTimes(1)
    // `WHEN_REQUIRED`: the client the driver builds must sign upload URLs that carry no checksum.
    expect(h.constructed).toHaveBeenCalledWith({
      region: 'eu-west-3',
      endpoint: 'http://localhost:9000',
      forcePathStyle: true,
      credentials,
      requestChecksumCalculation: 'WHEN_REQUIRED'
    })
    expect(h.ownSend).toHaveBeenCalledTimes(2)
    expect(h.ownSend.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand)
  })
})

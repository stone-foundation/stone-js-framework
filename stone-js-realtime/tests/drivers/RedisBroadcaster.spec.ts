import { RedisBroadcaster } from '../../src/drivers/RedisBroadcaster'
import { MemoryConnectionStore } from '../../src/drivers/MemoryConnectionStore'

const h = vi.hoisted(() => {
  const sub: any = { on: vi.fn(), psubscribe: vi.fn(), quit: vi.fn() }
  const pub: any = { publish: vi.fn(), duplicate: vi.fn(() => sub), quit: vi.fn() }
  const Ctor = vi.fn(function () { return pub })
  return { pub, sub, Ctor }
})

vi.mock('ioredis', () => ({ default: h.Ctor }))

const flush = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 5)) }
const messageHandler = (): ((channel: string, raw: string) => void) => {
  const handler = h.sub.on.mock.calls.find((call: any[]) => call[0] === 'pmessage')[1]
  return (channel, raw) => { handler('realtime:*', channel, raw) }
}

describe('RedisBroadcaster', () => {
  beforeEach(() => {
    h.pub.publish.mockReset()
    h.pub.duplicate.mockClear().mockReturnValue(h.sub)
    h.sub.on.mockReset()
    h.sub.psubscribe.mockReset()
    h.sub.quit.mockReset()
    h.pub.quit.mockReset()
    h.Ctor.mockClear()
  })

  // A connection name keeps its clients for the process: each test starts from none.
  afterEach(async () => {
    for (const name of ['redis', 'rt']) { await RedisBroadcaster.create({ name, driver: 'redis' }).close() }
  })

  it('defaults its name/prefix and honours custom ones', () => {
    expect(RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub }).name).toBe('redis')
    expect(RedisBroadcaster.create({ driver: 'redis', client: h.pub } as any).name).toBe('redis')
    expect(RedisBroadcaster.create({ name: 'rt', driver: 'redis', client: h.pub }).name).toBe('rt')
  })

  it('broadcast publishes a JSON message on the prefixed channel', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', prefix: 'rt', client: h.pub })
    await broadcaster.broadcast('room', 'ping', { n: 1 })
    expect(h.pub.publish).toHaveBeenCalledWith('rt:room', JSON.stringify({ channel: 'room', event: 'ping', payload: { n: 1 } }))
  })

  it('to().emit() delegates to broadcast', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    await broadcaster.to('room').emit('hi')
    expect(h.pub.publish).toHaveBeenCalledWith('realtime:room', expect.stringContaining('"event":"hi"'))
  })

  it('on subscribes once, to everything under the prefix, and delivers incoming messages to local and wildcard listeners', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    const onRoom = vi.fn()
    const onAll = vi.fn()
    broadcaster.on('room', onRoom)
    broadcaster.on('room', vi.fn()) // a second listener, on the same channel or another, does not subscribe again
    broadcaster.on('*', onAll)
    await flush()

    expect(h.sub.psubscribe).toHaveBeenCalledWith('realtime:*')
    expect(h.sub.psubscribe).toHaveBeenCalledTimes(1)

    messageHandler()('realtime:room', JSON.stringify({ channel: 'room', event: 'ping', payload: 1 }))
    await flush()
    expect(onRoom).toHaveBeenCalledWith({ channel: 'room', event: 'ping', payload: 1 })
    expect(onAll).toHaveBeenCalledWith({ channel: 'room', event: 'ping', payload: 1 })
  })

  it('puts a backslash in front of every glob character of the prefix it subscribes under, and only there', async () => {
    // A prefix is text, not a pattern: the exact pattern sent to Redis is pinned, not just what it matches.
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', prefix: String.raw`a[1]*?\b-c`, client: h.pub })
    broadcaster.on('room', vi.fn())
    await flush()

    expect(h.sub.psubscribe).toHaveBeenCalledWith(String.raw`a\[1\]\*\?\\b-c:*`)
  })

  it('on() returns an unsubscribe that stops delivery', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    const listener = vi.fn()
    const off = broadcaster.on('room', listener)
    await flush()
    off()
    messageHandler()('realtime:room', JSON.stringify({ channel: 'room', event: 'x', payload: 0 }))
    await flush()
    expect(listener).not.toHaveBeenCalled()
  })

  it('delivers to wildcard-only listeners when a channel has none of its own', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    const onAll = vi.fn()
    broadcaster.on('*', onAll)
    await flush()
    messageHandler()('realtime:room', JSON.stringify({ channel: 'room', event: 'e', payload: 1 }))
    await flush()
    expect(onAll).toHaveBeenCalledWith({ channel: 'room', event: 'e', payload: 1 })
  })

  it('deliver tolerates malformed JSON and unprefixed channels', async () => {
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    const listener = vi.fn()
    broadcaster.on('room', listener)
    await flush()
    const handler = messageHandler()
    expect(() => handler('realtime:room', 'not json')).not.toThrow()
    handler('room', JSON.stringify({ channel: 'room', event: 'y', payload: 2 })) // unprefixed channel branch
    await flush()
    expect(listener).toHaveBeenCalledWith({ channel: 'room', event: 'y', payload: 2 })
  })

  it('builds a client from url / options / empty, or reuses the provided one', async () => {
    const connect = async (options: object): Promise<void> => {
      const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', ...options })
      await broadcaster.broadcast('c', 'e')
      await broadcaster.close()
    }

    await connect({ url: 'redis://x' })
    expect(h.Ctor).toHaveBeenCalledWith('redis://x')
    await connect({ options: { host: 'h' } })
    expect(h.Ctor).toHaveBeenCalledWith({ host: 'h' })
    await connect({})
    expect(h.Ctor).toHaveBeenCalledWith({})

    h.Ctor.mockClear()
    await connect({ client: h.pub })
    expect(h.Ctor).not.toHaveBeenCalled()
  })

  it('reuses the publisher as subscriber when the client cannot duplicate', async () => {
    const plain: any = { publish: vi.fn(), psubscribe: vi.fn(), on: vi.fn() }
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: plain })
    broadcaster.on('room', vi.fn())
    await flush()
    expect(plain.psubscribe).toHaveBeenCalledWith('realtime:*')
    expect(plain.on).toHaveBeenCalledWith('pmessage', expect.any(Function))
  })

  it('closes the clients it opened and leaves alone the one it was given', async () => {
    const given = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    given.on('room', vi.fn())
    await flush()
    await given.close()
    expect(h.sub.quit).toHaveBeenCalledTimes(1) // the duplicate it made
    expect(h.pub.quit).not.toHaveBeenCalled() // the application's

    const built = RedisBroadcaster.create({ name: 'rt', driver: 'redis', url: 'redis://x' })
    built.on('room', vi.fn())
    await flush()
    await built.close()
    expect(h.pub.quit).toHaveBeenCalledTimes(1) // the mocked constructor returns the same object: the one it built
  })

  it('closes a client that has no quit by disconnecting it, and survives one that fails to close', async () => {
    const disconnect = vi.fn()
    const rude: any = { publish: vi.fn(), duplicate: vi.fn(() => ({ on: vi.fn(), psubscribe: vi.fn(), disconnect })) }
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: rude })
    broadcaster.on('room', vi.fn())
    await flush()

    await expect(broadcaster.close()).resolves.toBeUndefined()
    expect(disconnect).toHaveBeenCalledTimes(1)

    h.sub.quit.mockRejectedValueOnce(new Error('already closed'))
    const failing = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    failing.on('room', vi.fn())
    await flush()
    await expect(failing.close()).resolves.toBeUndefined()
  })

  it('tries to join the fan-out again after a failure, instead of staying out for good', async () => {
    h.sub.psubscribe.mockRejectedValueOnce(new Error('connection refused'))
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    broadcaster.on('room', vi.fn())
    await flush()
    broadcaster.on('room', vi.fn())
    await flush()

    expect(h.sub.psubscribe).toHaveBeenCalledTimes(2)
  })

  it('publishes even when the subscription it was waiting for failed', async () => {
    h.sub.psubscribe.mockRejectedValueOnce(new Error('connection refused'))
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub })
    broadcaster.on('room', vi.fn())

    await broadcaster.broadcast('room', 'e')

    expect(h.pub.publish).toHaveBeenCalledTimes(1)
  })

  it('members delegates to the connection store', async () => {
    const store = MemoryConnectionStore.create()
    await store.add({ id: 'a', info: { user: 'Ana' } })
    await store.subscribe('a', 'room')
    const broadcaster = RedisBroadcaster.create({ name: 'redis', driver: 'redis', client: h.pub }, store)
    expect(await broadcaster.members('room')).toEqual([{ connectionId: 'a', info: { user: 'Ana' } }])
  })
})

describe('RedisBroadcaster without ioredis', () => {
  it('throws a helpful RealtimeError instructing to install ioredis', async () => {
    vi.resetModules()
    vi.doMock('ioredis', () => { throw new Error('Cannot find module ioredis') })
    const { RedisBroadcaster: Fresh } = await import('../../src/drivers/RedisBroadcaster')
    const { RealtimeError } = await import('../../src/errors/RealtimeError')
    await expect(Fresh.create({ name: 'redis', driver: 'redis' }).broadcast('c', 'e')).rejects.toThrow(RealtimeError)
    await expect(Fresh.create({ name: 'redis', driver: 'redis' }).broadcast('c', 'e')).rejects.toThrow(/ioredis/)
    vi.doUnmock('ioredis')
  })

  it('still records a socket, and a listener, it cannot deliver to: the first broadcast says why', async () => {
    vi.resetModules()
    vi.doMock('ioredis', () => { throw new Error('Cannot find module ioredis') })
    const { RedisBroadcaster: Fresh } = await import('../../src/drivers/RedisBroadcaster')
    const node = Fresh.create({ name: 'redis', driver: 'redis' })

    await node.store.add({ id: 'sock' })
    await node.store.subscribe('sock', 'room')
    node.on('room', () => {})

    expect((await node.members('room')).map((member) => member.connectionId)).toEqual(['sock'])
    await expect(node.broadcast('room', 'e')).rejects.toThrow(/ioredis/)
    vi.doUnmock('ioredis')
  })
})

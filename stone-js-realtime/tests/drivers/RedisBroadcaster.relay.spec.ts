import IORedis from 'ioredis'
import { RedisBroadcaster } from '../../src/drivers/RedisBroadcaster'
import { MemoryConnectionStore } from '../../src/drivers/MemoryConnectionStore'
import { ConnectionStore, RealtimeMessage } from '../../src/declarations'
import { FakeRedisServer, type FakeRedisClient } from '../helpers/FakeRedis'
import { findRedis, type RealRedis } from '../helpers/redisServer'

/**
 * What a node of a Redis fan-out owes its sockets.
 *
 * Several nodes run the same application behind a load balancer; each holds the sockets of the clients
 * that landed on it. A message published by any of them, through its `realtime` broadcaster, has to
 * reach the sockets subscribed to that channel on every node, the publisher's own included, once. A
 * "node" here is a broadcaster with its own name and its own connection store, which is all that
 * separates two processes as far as this driver is concerned.
 *
 * The same checks run against a real Redis when there is one (`STONE_TEST_REDIS_URL`, or a
 * `redis-server` on the PATH), and always against the in-repo wire stand-in, so the suite does not
 * depend on one being installed.
 */
interface Wire {
  /** A node: a broadcaster with its own connection store (or the one given), connected to the shared Redis. */
  node: (name: string, prefix?: string, store?: ConnectionStore) => RedisBroadcaster
  /** How many connections the shared Redis holds right now, the application's own among them. */
  connections: () => Promise<number>
  /** How many of those the application opened itself and handed to the driver, which does not close them. */
  applicationClients: () => number
}

const redis: RealRedis | undefined = await findRedis()
afterAll(async () => { await redis?.stop() })

const wires: Array<{ label: string, available: boolean, open: () => Promise<Wire & { done: () => Promise<void> }> }> = [
  {
    label: 'the in-repo wire stand-in',
    available: true,
    open: async () => {
      const server = new FakeRedisServer()
      // The application hands the driver a client of its own, once per connection name, as it would from
      // its configuration. It is the application's: the driver neither counts it nor closes it.
      const applicationClients = new Map<string, FakeRedisClient>()
      const clientOf = (name: string): FakeRedisClient => {
        const client = applicationClients.get(name) ?? server.connect()
        applicationClients.set(name, client)
        return client
      }
      return {
        node: (name, prefix, store) => RedisBroadcaster.create({ name, driver: 'redis', prefix, client: clientOf(name) }, store ?? MemoryConnectionStore.create(name)),
        connections: async () => server.connections,
        applicationClients: () => applicationClients.size,
        done: async () => {}
      }
    }
  },
  {
    label: 'a real Redis',
    available: redis !== undefined,
    open: async () => {
      const admin = new IORedis(redis?.url as string)
      const baseline = async (): Promise<number> => String(await admin.client('LIST')).trim().split('\n').length
      const before = await baseline()
      return {
        node: (name, prefix, store) => RedisBroadcaster.create({ name, driver: 'redis', prefix, url: redis?.url }, store ?? MemoryConnectionStore.create(name)),
        connections: async () => (await baseline()) - before,
        applicationClients: () => 0,
        done: async () => { admin.disconnect() }
      }
    }
  }
]

describe.each(wires)('a Redis fan-out, on $label', ({ available, open }) => {
  let wire: Wire & { done: () => Promise<void> }
  const nodes: RedisBroadcaster[] = []
  let sequence = 0

  const unique = (label: string): string => `${label}-${++sequence}-${process.pid}`

  /** A node of the fleet; the test names it, the wire gives it its own store and connection. */
  const node = (label: string, prefix?: string): RedisBroadcaster => {
    const created = wire.node(unique(label), prefix)
    nodes.push(created)
    return created
  }

  /** A socket as the Node WebSocket adapter registers it: in the node's store, subscribed to channels. */
  async function socket (on: RedisBroadcaster, id: string, ...channels: string[]): Promise<RealtimeMessage[]> {
    const inbox: RealtimeMessage[] = []
    await on.store.add({ id, send: (message) => { inbox.push(message) } })
    for (const channel of channels) { await on.store.subscribe(id, channel) }
    return inbox
  }

  const quiet = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 150)) }

  beforeEach(async () => { if (available) { wire = await open() } })

  afterEach(async () => {
    if (!available) { return }
    await Promise.all(nodes.splice(0).map(async (each) => { await each.close() }))
    await wire.done()
  })

  it.skipIf(!available)('delivers what one node publishes to the sockets of another node', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const onOther = await socket(other, 'sock-b', 'room:1')

    await publisher.broadcast('room:1', 'news', { n: 1 })

    await vi.waitFor(() => { expect(onOther).toEqual([{ channel: 'room:1', event: 'news', payload: { n: 1 } }]) })
  })

  it.skipIf(!available)('delivers it to the sockets of the node that published, once', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const onPublisher = await socket(publisher, 'sock-a', 'room:1')
    const onOther = await socket(other, 'sock-b', 'room:1')

    await publisher.broadcast('room:1', 'news', { n: 1 })

    await vi.waitFor(() => { expect(onOther).toHaveLength(1) })
    await vi.waitFor(() => { expect(onPublisher).toHaveLength(1) })
    await quiet()
    expect(onPublisher).toHaveLength(1)
    expect(onOther).toHaveLength(1)
  })

  it.skipIf(!available)('reaches only the sockets that are members of the channel', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const members = await socket(other, 'member', 'room:1')
    const elsewhere = await socket(other, 'elsewhere', 'room:2')
    const nowhere = await socket(other, 'nowhere')

    await publisher.broadcast('room:1', 'news')

    await vi.waitFor(() => { expect(members).toHaveLength(1) })
    await quiet()
    expect(elsewhere).toEqual([])
    expect(nowhere).toEqual([])
  })

  it.skipIf(!available)('stops reaching a socket once it is gone', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const staying = await socket(other, 'staying', 'room:1')
    const leaving = await socket(other, 'leaving', 'room:1')
    await other.store.remove('leaving')

    await publisher.broadcast('room:1', 'news')

    await vi.waitFor(() => { expect(staying).toHaveLength(1) })
    await quiet()
    expect(leaving).toEqual([])
  })

  it.skipIf(!available)('stops reaching a socket that unsubscribed, and says who is present', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const staying = await socket(other, 'staying', 'room:1')
    const unsubscribed = await socket(other, 'unsubscribed', 'room:1')
    await other.store.unsubscribe('unsubscribed', 'room:1')

    await publisher.broadcast('room:1', 'news')

    await vi.waitFor(() => { expect(staying).toHaveLength(1) })
    await quiet()
    expect(unsubscribed).toEqual([])
    expect((await other.members('room:1')).map((member) => member.connectionId)).toEqual(['staying'])
    expect((await other.store.connectionsFor('room:1')).map((connection) => connection.id)).toEqual(['staying'])
  })

  it.skipIf(!available)('keeps delivering to the others when one socket cannot be written to', async () => {
    const publisher = node('publisher')
    const other = node('other')
    await other.store.add({ id: 'broken', send: () => { throw new Error('socket is closing') } })
    await other.store.subscribe('broken', 'room:1')
    await other.store.add({ id: 'async-broken', send: async () => { throw new Error('socket is closing') } })
    await other.store.subscribe('async-broken', 'room:1')
    const healthy = await socket(other, 'healthy', 'room:1')

    await publisher.broadcast('room:1', 'first')
    await publisher.broadcast('room:1', 'second')

    await vi.waitFor(() => { expect(healthy.map((message) => message.event)).toEqual(['first', 'second']) })
  })

  it.skipIf(!available)('keeps the order in which messages were published', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const inbox = await socket(other, 'sock-b', 'room:1')

    for (let n = 0; n < 20; n++) { await publisher.broadcast('room:1', 'tick', n) }

    await vi.waitFor(() => { expect(inbox).toHaveLength(20) })
    expect(inbox.map((message) => message.payload)).toEqual(Array.from({ length: 20 }, (_, n) => n))
  })

  it.skipIf(!available)('does not cross into another prefix', async () => {
    const publisher = node('publisher', 'tenant-a')
    const sameTenant = node('same', 'tenant-a')
    const otherTenant = node('other', 'tenant-b')
    const heardBySame = await socket(sameTenant, 'a', 'room:1')
    const heardByOther = await socket(otherTenant, 'b', 'room:1')

    await publisher.broadcast('room:1', 'news')

    await vi.waitFor(() => { expect(heardBySame).toHaveLength(1) })
    await quiet()
    expect(heardByOther).toEqual([])
  })

  it.skipIf(!available)('treats a prefix that looks like a glob as the plain text it is', async () => {
    const publisher = node('publisher', 'app[1]*')
    const same = node('same', 'app[1]*')
    const lookalike = node('lookalike', 'app1xyz')
    const heardBySame = await socket(same, 'a', 'room:1')
    const heardByLookalike = await socket(lookalike, 'b', 'room:1')

    await publisher.broadcast('room:1', 'news')

    await vi.waitFor(() => { expect(heardBySame).toHaveLength(1) })
    await quiet()
    expect(heardByLookalike).toEqual([])
  })

  it.skipIf(!available)('also feeds the listeners of every node, with `*` hearing every channel', async () => {
    const publisher = node('publisher')
    const other = node('other')
    const onRoom: RealtimeMessage[] = []
    const onEverything: RealtimeMessage[] = []
    other.on('room:1', (message) => { onRoom.push(message) })
    other.on('*', (message) => { onEverything.push(message) })
    const onPublisher: RealtimeMessage[] = []
    publisher.on('room:1', (message) => { onPublisher.push(message) })
    // A listener has no `add` to wait for: probe until the other node hears, then it is subscribed.
    await vi.waitFor(async () => {
      await publisher.broadcast('room:1', 'probe')
      expect(onRoom.length).toBeGreaterThan(0)
    })
    await quiet()

    await publisher.broadcast('room:1', 'news')
    await publisher.broadcast('room:2', 'elsewhere')

    const events = (heard: RealtimeMessage[]): string[] => heard.map((message) => message.event).filter((event) => event !== 'probe')
    await vi.waitFor(() => { expect(events(onEverything)).toEqual(['news', 'elsewhere']) })
    await quiet()
    expect(events(onRoom)).toEqual(['news'])
    expect(events(onPublisher)).toEqual(['news'])
  })

  it.skipIf(!available)('keeps delivering when a listener throws, and when the store cannot say who is a member', async () => {
    const publisher = node('publisher')
    const name = unique('fragile')
    const store = MemoryConnectionStore.create(name)
    vi.spyOn(store, 'connectionsFor').mockRejectedValue(new Error('store down'))
    const fragile = wire.node(name, undefined, store)
    nodes.push(fragile)
    await fragile.store.add({ id: 'sock', send: () => {} })
    const heard: string[] = []
    fragile.on('room:1', (message) => { heard.push(message.event); if (message.event === 'first') { throw new Error('listener bug') } })
    await vi.waitFor(async () => { await publisher.broadcast('room:1', 'probe'); expect(heard.length).toBeGreaterThan(0) })
    await quiet()
    heard.length = 0

    await publisher.broadcast('room:1', 'first')
    await publisher.broadcast('room:1', 'second')

    await vi.waitFor(() => { expect(heard).toEqual(['first', 'second']) })
  })

  it.skipIf(!available)('stops feeding a listener that unsubscribed', async () => {
    const publisher = node('publisher')
    const heard: RealtimeMessage[] = []
    const off = publisher.on('room:1', (message) => { heard.push(message) })
    await vi.waitFor(async () => { await publisher.broadcast('room:1', 'probe'); expect(heard.length).toBeGreaterThan(0) })
    await quiet()
    off()
    heard.length = 0

    await publisher.broadcast('room:1', 'news')
    await quiet()

    expect(heard).toEqual([])
  })

  describe('what a node costs the Redis it talks to', () => {
    it.skipIf(!available)('is one connection for a node that only publishes, however many times it does', async () => {
      const publisher = node('publisher')

      for (let n = 0; n < 5; n++) { await publisher.broadcast('room:1', 'news') }

      expect(await wire.connections()).toBe(1)
    })

    it.skipIf(!available)('is two for a node that also holds sockets, however many it holds', async () => {
      const holder = node('holder')

      await socket(holder, 'one', 'room:1')
      await socket(holder, 'two', 'room:1')
      await holder.broadcast('room:1', 'news')

      expect(await wire.connections()).toBe(2)
    })

    it.skipIf(!available)('does not grow with the number of events the application handles', async () => {
      // The container, and with it the broadcaster, is rebuilt for every event. What a rebuilt one finds
      // is the connection its name already has, not a new one.
      const name = unique('stateless')
      const first = wire.node(name)
      nodes.push(first)
      const inbox = await socket(first, 'sock', 'room:1')

      for (let event = 0; event < 5; event++) {
        const perEvent = wire.node(name)
        await perEvent.broadcast('room:1', 'news', event)
      }

      await vi.waitFor(() => { expect(inbox).toHaveLength(5) })
      expect(await wire.connections()).toBe(2)
    })

    it.skipIf(!available)('is nothing once the node is closed, but for a client the application gave it', async () => {
      const holder = node('holder')
      await socket(holder, 'one', 'room:1')
      await holder.broadcast('room:1', 'news')

      await holder.close()

      await vi.waitFor(async () => { expect(await wire.connections()).toBe(wire.applicationClients()) })
    })

    it.skipIf(!available)('can be closed twice, and used again afterwards', async () => {
      const holder = node('holder')
      await holder.close()
      await holder.close()
      const inbox = await socket(holder, 'one', 'room:1')

      await holder.broadcast('room:1', 'again')

      await vi.waitFor(() => { expect(inbox).toHaveLength(1) })
    })
  })
})

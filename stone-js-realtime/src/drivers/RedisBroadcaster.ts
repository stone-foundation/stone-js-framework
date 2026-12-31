import { resolveModuleDefault } from '@stone-js/core'
import { RealtimeError } from '../errors/RealtimeError'
import { MemoryConnectionStore } from './MemoryConnectionStore'
import {
  ALL_CHANNELS,
  Broadcaster,
  Connection,
  ConnectionStore,
  PresenceMember,
  RealtimeListener,
  RealtimeMessage,
  RedisBroadcasterOptions
} from '../declarations'

/**
 * What one named Redis connection holds for the whole process: its clients, its listeners, and the
 * stores whose sockets it delivers to.
 *
 * Held here, and not by the broadcaster, because the container is rebuilt for every event and the
 * broadcaster with it. Held per instance, every event opened two more Redis connections that nothing
 * ever closed, a listener registered during one event was gone for the next, and nothing in the
 * process stayed subscribed long enough to receive what another node published. A Redis driver is the
 * kind of thing that is allowed to outlive an event: choosing it is choosing to hold connections.
 * Same shape, and same reason, as the subscriptions of the memory broadcaster.
 *
 * Keyed by the broadcaster's configured name, so two connections keep their own clients.
 */
interface Link {
  prefix: string
  pub?: Promise<any>
  sub?: Promise<any>
  /** The clients this driver opened, and so the ones it closes. A client the application gave is its own. */
  owned: any[]
  /** The stores holding the sockets of this node. */
  stores: Set<ConnectionStore>
  /** The local listeners, by channel. */
  listeners: Map<string, Set<RealtimeListener>>
  /** What is still being delivered: messages are handed to sockets in the order they arrived. */
  inbox: Promise<void>
}

const links = new Map<string, Link>()

/** The link a name works through, created the first time that name is used. */
function linkFor (name: string, prefix: string): Link {
  const existing = links.get(name)

  if (existing !== undefined) { return existing }

  const created: Link = { prefix, owned: [], stores: new Set(), listeners: new Map(), inbox: Promise.resolve() }
  links.set(name, created)

  return created
}

/** Escape what a Redis glob pattern would read as a wildcard, so that a prefix matches only itself. */
function literal (text: string): string {
  return text.replace(/[\\*?[\]]/g, String.raw`\$&`)
}

/**
 * The connection store of a Redis node, as the node hands it to whoever fills it.
 *
 * It is the store it wraps, with one addition: the first connection added to it tells the node that it
 * holds sockets, so the node joins the fan-out then, and not before. A node that only publishes never
 * subscribes.
 */
class RelayStore implements ConnectionStore {
  constructor (
    private readonly inner: ConnectionStore,
    private readonly join: (store: ConnectionStore) => Promise<void>
  ) {}

  async add (connection: Connection): Promise<void> {
    await this.inner.add(connection)
    // The socket is recorded either way. If the fan-out cannot be joined (no `ioredis`, say), the first
    // `broadcast` says so, with the same reason.
    await this.join(this.inner).catch(() => {})
  }

  async remove (connectionId: string): Promise<void> { await this.inner.remove(connectionId) }
  async subscribe (connectionId: string, channel: string): Promise<void> { await this.inner.subscribe(connectionId, channel) }
  async unsubscribe (connectionId: string, channel: string): Promise<void> { await this.inner.unsubscribe(connectionId, channel) }
  async connectionsFor (channel: string): Promise<Connection[]> { return await this.inner.connectionsFor(channel) }
  async members (channel: string): Promise<PresenceMember[]> { return await this.inner.members(channel) }
}

/**
 * Redis pub/sub broadcaster.
 *
 * Fans a broadcast out across every node via Redis pub/sub. `broadcast` publishes on a Redis channel
 * and does nothing else: every node that joined the fan-out, the publisher's included, receives the
 * message from Redis and delivers it, once, to its local listeners (`on`) and to the sockets that are
 * members of the channel in its {@link ConnectionStore}, the ones a WebSocket adapter registered. Going
 * through Redis for the publisher's own node too is what keeps a message from reaching a socket twice.
 *
 * A node joins the fan-out when it first has something to deliver to: when a connection is added to
 * `store`, or a listener is registered. It subscribes once, for every channel under its prefix, on a
 * dedicated connection (a Redis connection in subscribe mode cannot run other commands), and filters
 * locally; a node that only publishes opens one connection and subscribes to nothing. Delivery is
 * at-most-once, as Redis pub/sub is: a node that is not subscribed yet, or whose connection is down,
 * does not receive what was published meanwhile.
 *
 * The connections belong to the connection name, not to this instance, and are shared by every
 * instance of that name: the container is rebuilt for every event, and a broadcaster with it, but the
 * Redis connections are opened once. {@link RedisBroadcaster.close} ends them.
 *
 * `ioredis` is imported lazily as an optional peer dependency. Presence is read from the injected
 * store: a memory store knows only the sockets of this node.
 */
export class RedisBroadcaster implements Broadcaster {
  readonly name: string
  readonly store: ConnectionStore

  private readonly prefix: string
  private readonly options: RedisBroadcasterOptions

  /**
   * Create a Redis broadcaster.
   *
   * @param options - The connection options.
   * @param store - The connection store (defaults to an in-memory one).
   * @returns A new broadcaster.
   */
  static create (options: RedisBroadcasterOptions, store: ConnectionStore = MemoryConnectionStore.create()): RedisBroadcaster {
    return new this(options, store)
  }

  /**
   * @param options - The connection options.
   * @param store - The connection store.
   */
  constructor (options: RedisBroadcasterOptions, store: ConnectionStore = MemoryConnectionStore.create()) {
    this.options = options
    this.name = options.name ?? 'redis'
    this.prefix = options.prefix ?? 'realtime'
    this.store = new RelayStore(store, async (inner) => { await this.join(inner) })
  }

  /** @inheritdoc */
  async broadcast <T = unknown>(channel: string, event: string, payload?: T): Promise<void> {
    // A node that is joining the fan-out is subscribed before it speaks, so it hears itself.
    await this.link().sub?.catch(() => {})

    const pub = await this.pub()
    await pub.publish(this.channelKey(channel), JSON.stringify({ channel, event, payload }))
  }

  /** @inheritdoc */
  to (channel: string): { emit: <T = unknown>(event: string, payload?: T) => Promise<void> } {
    return { emit: async <T = unknown>(event: string, payload?: T) => { await this.broadcast(channel, event, payload) } }
  }

  /** @inheritdoc */
  on <T = unknown>(channel: string, listener: RealtimeListener<T>): () => void {
    const { listeners } = this.link()
    const set = listeners.get(channel) ?? new Set<RealtimeListener>()
    set.add(listener as RealtimeListener)
    listeners.set(channel, set)
    // Nothing awaits a listener, so nowhere to report a failure to join: the first `broadcast` does.
    this.join().catch(() => {})
    return () => { listeners.get(channel)?.delete(listener as RealtimeListener) }
  }

  /** @inheritdoc */
  async members (channel: string): Promise<PresenceMember[]> {
    return await this.store.members(channel)
  }

  /**
   * Close the Redis connections this name opened, and forget its listeners and stores.
   *
   * What a graceful shutdown calls, and what a test calls to start clean. A client the application
   * passed in as `client` is left open: it is the application's. Closing twice is harmless, and the
   * broadcaster can be used again afterwards, opening its connections anew.
   */
  async close (): Promise<void> {
    const link = links.get(this.name)

    if (link === undefined) { return }

    links.delete(this.name)
    link.stores.clear()
    link.listeners.clear()

    await Promise.allSettled([link.pub, link.sub])
    await Promise.allSettled(link.owned.map(async (client) => {
      if (typeof client.quit === 'function') { await client.quit() } else { client.disconnect() }
    }))
  }

  /**
   * The state this connection name holds for the process.
   *
   * @returns The link.
   */
  private link (): Link {
    return linkFor(this.name, this.prefix)
  }

  /**
   * The Redis channel name for a logical channel.
   *
   * @param channel - The logical channel.
   * @returns The prefixed Redis channel.
   */
  private channelKey (channel: string): string {
    return `${this.prefix}:${channel}`
  }

  /**
   * Join the fan-out: subscribe, once, to everything published under the prefix.
   *
   * @param store - The store whose sockets are delivered to, when one is added.
   * @returns A promise that resolves once the subscription is in place.
   */
  private async join (store?: ConnectionStore): Promise<void> {
    const link = this.link()

    if (store !== undefined) { link.stores.add(store) }

    link.sub = link.sub ?? this.subscribe(link)

    try {
      await link.sub
    } catch (error) {
      link.sub = undefined // the next attempt starts over
      throw error
    }
  }

  /**
   * Open the subscriber connection and subscribe it.
   *
   * @param link - The link whose messages it feeds.
   * @returns The subscriber client.
   */
  private async subscribe (link: Link): Promise<any> {
    const pub = await this.pub()
    const sub = typeof pub.duplicate === 'function' ? pub.duplicate() : pub
    if (sub !== pub) { link.owned.push(sub) }
    sub.on('pmessage', (_pattern: string, redisChannel: string, raw: string) => { this.receive(link, redisChannel, raw) })
    await sub.psubscribe(`${literal(link.prefix)}:*`)
    return sub
  }

  /**
   * Queue an incoming Redis message for delivery, behind the ones that arrived before it.
   *
   * @param link - The link the message arrived on.
   * @param redisChannel - The prefixed Redis channel the message arrived on.
   * @param raw - The raw JSON payload.
   */
  private receive (link: Link, redisChannel: string, raw: string): void {
    link.inbox = link.inbox.then(async () => { await this.deliver(link, redisChannel, raw) }).catch(() => {})
  }

  /**
   * Deliver an incoming Redis message to the local listeners, and to the sockets of this node that are
   * members of its channel. A socket that cannot be written to is skipped, not fatal to the others.
   *
   * @param link - The link the message arrived on.
   * @param redisChannel - The prefixed Redis channel the message arrived on.
   * @param raw - The raw JSON payload.
   */
  private async deliver (link: Link, redisChannel: string, raw: string): Promise<void> {
    const channel = redisChannel.startsWith(`${link.prefix}:`) ? redisChannel.slice(link.prefix.length + 1) : redisChannel
    let message: RealtimeMessage
    try {
      message = JSON.parse(raw) as RealtimeMessage
    } catch {
      return
    }

    for (const listener of link.listeners.get(channel) ?? []) { void listener(message) }
    for (const listener of link.listeners.get(ALL_CHANNELS) ?? []) { void listener(message) }

    // One socket is one connection id, whichever store it was found in.
    const sockets = new Map<string, Connection>()
    for (const store of link.stores) {
      for (const connection of await store.connectionsFor(channel).catch(() => [] as Connection[])) { sockets.set(connection.id, connection) }
    }

    await Promise.allSettled([...sockets.values()].map(async (connection) => { await connection.send?.(message) }))
  }

  /**
   * Lazily build (and share, by name) the publisher client.
   *
   * @returns The client.
   */
  private async pub (): Promise<any> {
    const link = this.link()
    link.pub = link.pub ?? this.build(link)
    return await link.pub
  }

  /**
   * Resolve the publisher client from a provided instance, a URL, or inline options.
   *
   * @param link - The link the client is opened for.
   * @returns The client.
   * @throws {RealtimeError} When `ioredis` is not installed.
   */
  private async build (link: Link): Promise<any> {
    if (this.options.client !== undefined && this.options.client !== null) {
      return this.options.client
    }
    const IORedis = await import('ioredis').then(resolveModuleDefault).catch(() => {
      throw new RealtimeError('The Redis broadcaster requires "ioredis". Install it: npm i ioredis')
    })
    const client = typeof this.options.url === 'string' ? new IORedis(this.options.url) : new IORedis(this.options.options ?? {})
    link.owned.push(client)
    return client
  }
}

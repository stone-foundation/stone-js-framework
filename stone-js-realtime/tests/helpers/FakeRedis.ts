/**
 * A stand-in for the wire between `ioredis` clients and a Redis server, used where no real Redis is
 * available. It is not a mock of the framework: it only carries what clients publish to the clients
 * that subscribed, with the parts of the Redis protocol the driver depends on:
 *
 * - a published message reaches every connection subscribed to its channel, or to a glob pattern that
 *   matches it, the publisher's own connection included (that is what makes "exactly once" a question);
 * - a connection that subscribed is in subscriber mode and cannot publish;
 * - delivery is asynchronous, as a network is;
 * - `duplicate()` opens a second, independent connection.
 */
export class FakeRedisServer {
  readonly clients = new Set<FakeRedisClient>()

  /** Open a connection. */
  connect (): FakeRedisClient {
    const client = new FakeRedisClient(this)
    this.clients.add(client)
    return client
  }

  /** How many connections are open. */
  get connections (): number {
    return this.clients.size
  }
}

type Handler = (...args: string[]) => void

/** One connection to the fake server, speaking the subset of the `ioredis` API the driver uses. */
export class FakeRedisClient {
  private readonly handlers = new Map<string, Handler[]>()
  private readonly channels = new Set<string>()
  private readonly patterns = new Set<string>()

  constructor (private readonly server: FakeRedisServer) {}

  /** A new, independent connection to the same server. */
  duplicate (): FakeRedisClient {
    return this.server.connect()
  }

  on (event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
    return this
  }

  async publish (channel: string, message: string): Promise<number> {
    if (this.channels.size + this.patterns.size > 0) {
      throw new Error('Connection in subscriber mode, only (P)SUBSCRIBE / (P)UNSUBSCRIBE / PING / QUIT are allowed')
    }

    let receivers = 0
    for (const client of this.server.clients) {
      for (const pattern of client.patterns) {
        if (matches(pattern, channel)) { receivers++; client.deliver('pmessage', pattern, channel, message) }
      }
      if (client.channels.has(channel)) { receivers++; client.deliver('message', channel, message) }
    }
    return receivers
  }

  async subscribe (...channels: string[]): Promise<number> {
    for (const channel of channels) { this.channels.add(channel) }
    return this.channels.size + this.patterns.size
  }

  async psubscribe (...patterns: string[]): Promise<number> {
    for (const pattern of patterns) { this.patterns.add(pattern) }
    return this.channels.size + this.patterns.size
  }

  async quit (): Promise<'OK'> {
    this.channels.clear()
    this.patterns.clear()
    this.server.clients.delete(this)
    return 'OK'
  }

  private deliver (event: string, ...args: string[]): void {
    setImmediate(() => { for (const handler of this.handlers.get(event) ?? []) { handler(...args) } })
  }
}

/** Redis glob matching, for the parts patterns are made of here: `*`, `?` and a backslash that escapes. */
function matches (pattern: string, channel: string): boolean {
  let source = ''
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]
    if (char === '*') { source += '[\\s\\S]*' } else if (char === '?') { source += '[\\s\\S]' } else if (char === '\\') { source += escapeRegExp(pattern[++index] ?? '') } else { source += escapeRegExp(char) }
  }
  return new RegExp(`^${source}$`).test(channel)
}

function escapeRegExp (value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

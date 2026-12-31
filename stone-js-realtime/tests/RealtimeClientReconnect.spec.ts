import { RealtimeClient } from '../src/RealtimeClient'
import { RealtimeError } from '../src/errors/RealtimeError'

/**
 * A socket the test drives by hand: it opens, fails and drops when the test says so, so the order of
 * events (and the time between them) is the test's. It speaks either dialect, Node's `on(event, fn)` or
 * the browser's `onopen` properties, depending on `style`.
 */
class ScriptedSocket {
  static style: 'node' | 'browser' = 'node'
  static all: ScriptedSocket[] = []
  static failConstruction?: Error

  readonly sent: string[] = []
  closed = false
  sendError?: Error
  private readonly handlers: Record<string, Function | undefined> = {}

  constructor (public readonly url: string) {
    if (ScriptedSocket.failConstruction !== undefined) { throw ScriptedSocket.failConstruction }
    ScriptedSocket.all.push(this)
  }

  static get last (): ScriptedSocket { return ScriptedSocket.all[ScriptedSocket.all.length - 1] }

  on (event: string, handler: Function): void { this.handlers[event] = handler }
  set onopen (handler: Function) { this.handlers.open = handler }
  set onmessage (handler: Function) { this.handlers.message = handler }
  set onerror (handler: Function) { this.handlers.error = handler }
  set onclose (handler: Function) { this.handlers.close = handler }

  send (data: string): void {
    if (this.sendError !== undefined) { throw this.sendError }
    this.sent.push(data)
  }

  close (): void { this.closed = true }
  emit (event: string, ...args: unknown[]): void { this.handlers[event]?.(...args) }
}

/** The same class, without `on`, so the client takes the browser path. */
class BrowserScriptedSocket extends ScriptedSocket {
  // @ts-expect-error a browser socket has no `on`
  on = undefined
}

const frames = (socket: ScriptedSocket): unknown[] => socket.sent.map((data) => JSON.parse(data))
const flush = async (): Promise<void> => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }

function clientFor (options: Partial<ConstructorParameters<typeof RealtimeClient>[0]> = {}, browser = false): RealtimeClient {
  return RealtimeClient.create({ url: 'wss://x', WebSocket: browser ? BrowserScriptedSocket : ScriptedSocket, ...options })
}

describe('RealtimeClient connecting and reconnecting', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    ScriptedSocket.all = []
    ScriptedSocket.failConstruction = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** Start `connect()` and open the socket it made. */
  async function open (client: RealtimeClient): Promise<ScriptedSocket> {
    const connecting = client.connect()
    await flush()
    const socket = ScriptedSocket.last
    socket.emit('open')
    await connecting
    return socket
  }

  describe('a failed connection', () => {
    it('rejects with what the socket said, naming the endpoint', async () => {
      const client = clientFor({ reconnect: false })
      const connecting = client.connect()
      await flush()
      const socketError = new Error('connect ECONNREFUSED 127.0.0.1:9')
      ScriptedSocket.last.emit('error', socketError)

      await expect(connecting).rejects.toThrow('Could not connect to wss://x (connect ECONNREFUSED 127.0.0.1:9).')
      await expect(connecting).rejects.toBeInstanceOf(RealtimeError)
      // An Error, not a bare value: a caller reads `.message` and `.cause` off whatever rejects.
      await expect(connecting).rejects.toBeInstanceOf(Error)
      await expect(connecting).rejects.toHaveProperty('cause', socketError)
      expect(client.connected).toBe(false)
    })

    it('rejects with the close code and reason when the socket closes before it opens', async () => {
      const client = clientFor({ reconnect: false })
      const connecting = client.connect()
      await flush()
      ScriptedSocket.last.emit('close', { code: 1006, reason: 'refused' })

      await expect(connecting).rejects.toThrow('Could not connect to wss://x (closed with code 1006: refused).')
    })

    it('rejects with the close code alone when there is no reason, and with the endpoint alone when there is nothing', async () => {
      const noReason = clientFor({ reconnect: false })
      const first = noReason.connect()
      await flush()
      ScriptedSocket.last.emit('close', { code: 1006, reason: '' })
      await expect(first).rejects.toThrow('Could not connect to wss://x (closed with code 1006).')

      const nothing = clientFor({ reconnect: false })
      const second = nothing.connect()
      await flush()
      ScriptedSocket.last.emit('error')
      await expect(second).rejects.toThrow('Could not connect to wss://x.')
    })

    it('settles once: the close that follows an error changes nothing', async () => {
      const client = clientFor({ reconnect: false })
      const connecting = client.connect()
      await flush()
      const socket = ScriptedSocket.last
      socket.emit('error', new Error('boom'))
      socket.emit('close', { code: 1006, reason: '' })

      await expect(connecting).rejects.toThrow('(boom)')
      expect(ScriptedSocket.all).toHaveLength(1)
    })

    it('hands the next call a new attempt, not the failed one', async () => {
      const client = clientFor({ reconnect: false })
      const first = client.connect()
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await expect(first).rejects.toThrow('down')

      await open(client)

      expect(ScriptedSocket.all).toHaveLength(2)
      expect(client.connected).toBe(true)
    })

    it('shares one attempt between concurrent callers', async () => {
      const client = clientFor()
      const connecting = [client.connect(), client.connect()]
      await flush()
      ScriptedSocket.last.emit('open')
      await Promise.all(connecting)

      expect(ScriptedSocket.all).toHaveLength(1)
    })

    it('is not retried when the WebSocket constructor refuses the endpoint', async () => {
      ScriptedSocket.failConstruction = new SyntaxError('The URL is invalid')
      const client = clientFor()

      await expect(client.connect()).rejects.toThrow('The URL is invalid')

      expect(vi.getTimerCount()).toBe(0)
    })

    it('is not retried when there is no WebSocket implementation', async () => {
      vi.stubGlobal('WebSocket', undefined)
      vi.doMock('ws', () => { throw new Error('Cannot find module ws') })
      vi.resetModules()
      const { RealtimeClient: Fresh } = await import('../src/RealtimeClient')

      await expect(Fresh.create({ url: 'wss://x' }).connect()).rejects.toThrow(/No WebSocket implementation/)

      expect(vi.getTimerCount()).toBe(0)
      vi.unstubAllGlobals()
      vi.doUnmock('ws')
    })

    it('reports a connection that closes while frames are being replayed as a failed attempt', async () => {
      const client = clientFor({ reconnect: false })
      client.subscribe('room').catch(() => {}) // remembered, though the attempt it started fails
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()
      const connecting = client.connect()
      await flush()
      const socket = ScriptedSocket.last
      socket.sendError = new Error('socket is closing')
      socket.emit('open')

      await expect(connecting).rejects.toThrow('Could not connect to wss://x (socket is closing).')
      expect(client.connected).toBe(false)
    })
  })

  describe('backoff', () => {
    /** Fail the attempt in flight, then return how long the client chose to wait before the next one. */
    async function failedAttempt (client: RealtimeClient, timeouts: ReturnType<typeof vi.spyOn>): Promise<number> {
      const before = timeouts.mock.calls.length
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()
      return timeouts.mock.calls[before][1] as number
    }

    it('doubles the wait after each failure, up to a cap, and begins again once connected', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      const timeouts = vi.spyOn(globalThis, 'setTimeout')
      const client = clientFor({ reconnect: { initialDelay: 100, maxDelay: 500, jitter: 0 } })
      client.connect().catch(() => {})
      await flush()

      const waits: number[] = []
      for (let attempt = 0; attempt < 5; attempt++) {
        waits.push(await failedAttempt(client, timeouts))
        await vi.advanceTimersByTimeAsync(waits[attempt])
      }
      expect(waits).toEqual([100, 200, 400, 500, 500])

      ScriptedSocket.last.emit('open')
      await flush()
      ScriptedSocket.last.emit('close', { code: 1006, reason: '' })
      await flush()
      expect(timeouts.mock.calls.at(-1)?.[1]).toBe(100)
    })

    it('draws each wait between its share of jitter and the whole', async () => {
      const random = vi.spyOn(Math, 'random')
      const timeouts = vi.spyOn(globalThis, 'setTimeout')
      const client = clientFor({ reconnect: { initialDelay: 1000, jitter: 0.5 } })
      client.connect().catch(() => {})
      await flush()

      random.mockReturnValue(0)
      expect(await failedAttempt(client, timeouts)).toBe(1000)

      await vi.advanceTimersByTimeAsync(1000)
      random.mockReturnValue(1)
      expect(await failedAttempt(client, timeouts)).toBe(1000) // 2000 * (1 - 0.5 * 1)
    })

    it('has defaults that are bounded: 500 ms, doubling, never past 30 s', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      const timeouts = vi.spyOn(globalThis, 'setTimeout')
      const client = clientFor()
      client.connect().catch(() => {})
      await flush()

      const waits: number[] = []
      for (let attempt = 0; attempt < 9; attempt++) {
        const wait = await failedAttempt(client, timeouts)
        waits.push(wait)
        await vi.advanceTimersByTimeAsync(wait)
      }

      expect(waits.slice(0, 3)).toEqual([500, 1000, 2000])
      expect(Math.max(...waits)).toBe(30000)
    })

    it('treats `true` as the defaults and corrects settings that make no sense', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(1)
      const timeouts = vi.spyOn(globalThis, 'setTimeout')
      const client = clientFor({ reconnect: { initialDelay: -5, maxDelay: 100, factor: 0.1, jitter: 7 } })
      client.connect().catch(() => {})
      await flush()

      expect(await failedAttempt(client, timeouts)).toBe(0) // a negative delay is 0, and jitter 7 is 1: nothing left of it

      const always = clientFor({ reconnect: true })
      always.connect().catch(() => {})
      await flush()
      expect(await failedAttempt(always, timeouts)).toBe(250) // 500 * (1 - 0.5 * 1)
    })

    it('gives up after maxAttempts failures in a row, and a later connect() has a fresh budget', async () => {
      const client = clientFor({ reconnect: { initialDelay: 10, jitter: 0, maxAttempts: 2 } })
      client.connect().catch(() => {})
      await flush()

      for (let attempt = 0; attempt < 2; attempt++) {
        ScriptedSocket.last.emit('error', new Error('down'))
        await vi.advanceTimersByTimeAsync(10_000)
      }
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()

      expect(ScriptedSocket.all).toHaveLength(3) // the first attempt and two retries
      expect(vi.getTimerCount()).toBe(0)

      client.connect().catch(() => {})
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()
      expect(ScriptedSocket.all).toHaveLength(4)
      expect(vi.getTimerCount()).toBe(1) // and it is retrying again
    })

    it('does not keep a Node process alive while it waits', async () => {
      const unref = vi.fn()
      const realSetTimeout = globalThis.setTimeout
      vi.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void, delay: number) => {
        const timer = realSetTimeout(callback, delay)
        ;(timer as unknown as { unref: () => void }).unref = unref
        return timer
      }) as unknown as typeof setTimeout)
      const client = clientFor()
      client.connect().catch(() => {})
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()

      expect(unref).toHaveBeenCalledTimes(1)
    })

    it('copes with a timer that has no unref, as in a browser', async () => {
      vi.spyOn(globalThis, 'setTimeout').mockImplementation((() => 7) as unknown as typeof setTimeout)
      const client = clientFor()
      client.connect().catch(() => {})
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()

      expect(client.connected).toBe(false)
    })
  })

  describe('a connection that drops', () => {
    it('is retried, asking again for every channel, on a Node-style socket', async () => {
      const client = clientFor({ reconnect: { initialDelay: 100, jitter: 0 } })
      client.on('room', () => {})
      const first = await open(client)
      await client.subscribe('lobby')
      expect(frames(first)).toEqual([{ type: 'subscribe', channel: 'room' }, { type: 'subscribe', channel: 'lobby' }])

      first.emit('close', { code: 1006, reason: '' })
      expect(client.connected).toBe(false)
      await vi.advanceTimersByTimeAsync(100)
      const second = ScriptedSocket.last
      second.emit('open')
      await flush()

      expect(second).not.toBe(first)
      expect(client.connected).toBe(true)
      expect(frames(second)).toEqual([{ type: 'subscribe', channel: 'room' }, { type: 'subscribe', channel: 'lobby' }])
    })

    it('is retried on a browser-style socket too', async () => {
      const client = clientFor({ reconnect: { initialDelay: 100, jitter: 0 } }, true)
      const heard = vi.fn()
      client.on('room', heard)
      await flush()
      const first = ScriptedSocket.last
      first.emit('open')
      await flush()

      first.emit('close', { code: 1001 })
      await vi.advanceTimersByTimeAsync(100)
      const second = ScriptedSocket.last
      second.emit('open')
      await flush()
      second.emit('message', { data: JSON.stringify({ channel: 'room', event: 'e', payload: 1 }) })

      expect(second).not.toBe(first)
      expect(heard).toHaveBeenCalledWith({ channel: 'room', event: 'e', payload: 1 })
    })

    it('stays gone when reconnecting is off, until connect() is called', async () => {
      const client = clientFor({ reconnect: false })
      const first = await open(client)

      first.emit('close', { code: 1006, reason: '' })
      await vi.advanceTimersByTimeAsync(120_000)

      expect(client.connected).toBe(false)
      expect(ScriptedSocket.all).toHaveLength(1)

      await open(client)
      expect(client.connected).toBe(true)
    })

    it('attempts at once when connect() is called while a retry is waiting', async () => {
      const client = clientFor({ reconnect: { initialDelay: 60_000, jitter: 0 } })
      const first = await open(client)
      first.emit('close', { code: 1006, reason: '' })
      expect(vi.getTimerCount()).toBe(1)

      await open(client)

      expect(ScriptedSocket.all).toHaveLength(2)
      expect(client.connected).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('ignores what a replaced socket still says', async () => {
      const client = clientFor({ reconnect: { initialDelay: 10, jitter: 0 } })
      const heard = vi.fn()
      client.on('room', heard)
      const first = await open(client)
      first.emit('close', { code: 1006, reason: '' })
      await vi.advanceTimersByTimeAsync(10)
      ScriptedSocket.last.emit('open')
      await flush()

      first.emit('message', JSON.stringify({ channel: 'room', event: 'late', payload: 1 }))
      first.emit('close', { code: 1006, reason: '' })
      first.emit('open')

      expect(heard).not.toHaveBeenCalled()
      expect(client.connected).toBe(true)
      expect(ScriptedSocket.all).toHaveLength(2)
    })
  })

  describe('close()', () => {
    it('cancels a retry that is waiting: no timer is left, nothing connects later', async () => {
      const client = clientFor({ reconnect: { initialDelay: 5000, jitter: 0 } })
      const socket = await open(client)
      socket.emit('close', { code: 1006, reason: '' })
      expect(vi.getTimerCount()).toBe(1)

      client.close()
      await vi.advanceTimersByTimeAsync(60_000)

      expect(vi.getTimerCount()).toBe(0)
      expect(ScriptedSocket.all).toHaveLength(1)
      expect(client.connected).toBe(false)
    })

    it('leaves no timer behind when it ends a connection that is up', async () => {
      const client = clientFor()
      const socket = await open(client)

      client.close()
      socket.emit('close', { code: 1000, reason: '' }) // the close the socket reports back is not a drop

      expect(vi.getTimerCount()).toBe(0)
      expect(socket.closed).toBe(true)
    })

    it('rejects the connect() that is waiting, and ignores the socket that opens late', async () => {
      const client = clientFor()
      const connecting = client.connect()
      await flush()
      const socket = ScriptedSocket.last

      client.close()
      socket.emit('open')
      socket.emit('error', new Error('closed before the connection was established'))

      await expect(connecting).rejects.toThrow('The realtime client was closed before it connected to wss://x.')
      expect(socket.closed).toBe(true)
      expect(client.connected).toBe(false)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('rejects a connect() that has not made its socket yet, and makes none', async () => {
      const client = clientFor()
      const connecting = client.connect()
      client.close()

      await expect(connecting).rejects.toThrow('The realtime client was closed before it connected to wss://x.')
      expect(ScriptedSocket.all).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('does not retry the attempt it just aborted', async () => {
      const client = clientFor()
      const connecting = client.connect().catch(() => {})
      await flush()
      client.close()
      await connecting
      await vi.advanceTimersByTimeAsync(120_000)

      expect(ScriptedSocket.all).toHaveLength(1)
    })

    it('lets a later connect() start over', async () => {
      const client = clientFor()
      await open(client)
      client.close()

      await open(client)

      expect(client.connected).toBe(true)
      expect(ScriptedSocket.all).toHaveLength(2)
    })
  })

  describe('subscriptions', () => {
    it('does not open a connection just to unsubscribe', async () => {
      const client = clientFor()

      await client.unsubscribe('room')

      expect(ScriptedSocket.all).toHaveLength(0)
    })

    it('does not ask again, after a reconnection, for a channel that was unsubscribed', async () => {
      const client = clientFor({ reconnect: { initialDelay: 10, jitter: 0 } })
      client.subscribe('room').catch(() => {})
      await flush()
      ScriptedSocket.last.emit('open')
      await flush()
      await client.unsubscribe('room')
      ScriptedSocket.last.emit('close', { code: 1006, reason: '' })
      await vi.advanceTimersByTimeAsync(10)
      ScriptedSocket.last.emit('open')
      await flush()

      expect(frames(ScriptedSocket.last)).toEqual([])
    })

    it('asks once for a channel it listens to, not once from on() and once from the replay', async () => {
      const client = clientFor()
      client.on('room', () => {})
      await flush()
      ScriptedSocket.last.emit('open')
      await flush()

      expect(frames(ScriptedSocket.last)).toEqual([{ type: 'subscribe', channel: 'room' }])
    })

    it('does not report, from on(), a connection that cannot be opened', async () => {
      const client = clientFor({ reconnect: false })
      client.on('room', () => {})
      await flush()
      ScriptedSocket.last.emit('error', new Error('down'))
      await flush()

      expect(client.connected).toBe(false) // and nothing was thrown unhandled
    })

    it('tells the caller when a frame cannot be written because the socket is closing', async () => {
      const client = clientFor({ reconnect: false })
      const socket = await open(client)
      socket.sendError = new Error('WebSocket is not open: readyState 2 (CLOSING)')

      await expect(client.broadcast('room', 'e')).rejects.toThrow('The realtime connection to wss://x is not open.')
    })

    it('says the same when the socket throws something that is not an Error', async () => {
      const client = clientFor({ reconnect: false })
      const socket = await open(client)
      socket.send = () => { throw 'closing' } // eslint-disable-line @typescript-eslint/only-throw-error

      await expect(client.broadcast('room', 'e')).rejects.toThrow('The realtime connection to wss://x is not open.')
    })
  })
})

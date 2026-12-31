import { resolveModuleDefault } from '@stone-js/core'
import { RealtimeError } from './errors/RealtimeError'
import { ALL_CHANNELS, Broadcaster, PresenceMember, RealtimeListener, RealtimeMessage } from './declarations'

/**
 * Options for the isomorphic {@link RealtimeClient}.
 */
export interface RealtimeClientOptions {
  /** The WebSocket endpoint to connect to. */
  url: string
  /** Optional subprotocols passed to the WebSocket. */
  protocols?: string | string[]
  /** A WebSocket implementation to use (defaults to the global one, else lazily `ws` on Node). */
  WebSocket?: any
  /**
   * Whether, and how, the client reconnects.
   *
   * On by default: a connection that drops, or an attempt that fails, is retried with an exponential
   * backoff that is capped and jittered, and the channels the client listens to are asked for again
   * each time the connection is back. `false` turns it off, so a lost connection stays lost until
   * `connect()` is called. `close()` stops it either way.
   *
   * The wait before attempt `n` (counting from 0) is `initialDelay * factor ** n`, never more than
   * `maxDelay`, then shortened by a random share of up to `jitter` of itself, so that a crowd of
   * clients that lost the same server does not come back at the same instant.
   *
   * `connect()` itself still rejects when an attempt fails, with or without reconnection.
   */
  reconnect?: boolean | {
    /** Milliseconds before the first retry. Defaults to 500. */
    initialDelay?: number
    /** The longest wait between two attempts, in milliseconds. Defaults to 30 000. */
    maxDelay?: number
    /** How much the wait grows from one attempt to the next. Defaults to 2. */
    factor?: number
    /** The share of each wait that is randomised, from 0 (none) to 1 (down to nothing). Defaults to 0.5. */
    jitter?: number
    /** Give up after this many attempts in a row have failed. Defaults to never. */
    maxAttempts?: number
  }
}

/** A control/event frame exchanged with the server. */
interface Frame {
  /** The frame kind. */
  type: 'event' | 'subscribe' | 'unsubscribe'
  /** The channel. */
  channel: string
  /** The event name (for `event` frames). */
  event?: string
  /** The payload (for `event` frames). */
  payload?: unknown
}

/** The reconnection settings once the defaults are filled in. */
interface Backoff {
  initialDelay: number
  maxDelay: number
  factor: number
  jitter: number
  maxAttempts: number
}

/**
 * The isomorphic realtime client.
 *
 * The *same* {@link Broadcaster} API the backend uses, aimed at a server: `broadcast`/`to().emit`
 * send an event up the socket, `on` subscribes a local listener to incoming events. Runs in the
 * browser (global `WebSocket`) and on Node (lazy optional `ws`), so the domain code that emits and
 * listens is written once and the transport is resolved by the context.
 *
 * The state here (the socket, the channels it listens to, the retry timer) belongs to this client and
 * to nothing else: it is a client class, not a piece of the framework that outlives an event.
 */
export class RealtimeClient implements Broadcaster {
  readonly name: string = 'client'

  private socket?: any
  private ready: boolean = false
  private wanted: boolean = false
  private attempt: number = 0
  private attempting?: Promise<void>
  private abort?: (error: Error) => void
  private timer?: ReturnType<typeof setTimeout>
  private readonly channels = new Set<string>()
  private readonly listeners = new Map<string, Set<RealtimeListener>>()

  /**
   * Create a realtime client.
   *
   * @param options - The client options.
   * @returns A new client.
   */
  static create (options: RealtimeClientOptions): RealtimeClient {
    return new this(options)
  }

  /**
   * @param options - The client options.
   */
  constructor (private readonly options: RealtimeClientOptions) {}

  /**
   * Whether the socket is open.
   *
   * @returns True while connected, false before the first connection, while reconnecting and after `close()`.
   */
  get connected (): boolean {
    return this.ready
  }

  /**
   * Open the connection (idempotent), now.
   *
   * Called while a retry is waiting for its turn, it does not wait: it attempts at once.
   *
   * @returns A promise that resolves once the socket is open.
   * @throws {RealtimeError} When the connection cannot be opened, or `close()` is called meanwhile.
   */
  async connect (): Promise<void> {
    if (this.ready) { return }

    this.wanted = true
    this.clearTimer()
    this.attempting = this.attempting ?? this.tryOnce()

    return await this.attempting
  }

  /** @inheritdoc */
  async broadcast <T = unknown>(channel: string, event: string, payload?: T): Promise<void> {
    await this.send({ type: 'event', channel, event, payload })
  }

  /** @inheritdoc */
  to (channel: string): { emit: <T = unknown>(event: string, payload?: T) => Promise<void> } {
    return { emit: async <T = unknown>(event: string, payload?: T) => { await this.broadcast(channel, event, payload) } }
  }

  /**
   * @inheritdoc
   *
   * A connection that cannot be opened is not reported here (nothing is awaiting it): with
   * reconnection on, it is retried; call `connect()` to be told.
   */
  on <T = unknown>(channel: string, listener: RealtimeListener<T>): () => void {
    const set = this.listeners.get(channel) ?? new Set<RealtimeListener>()
    set.add(listener as RealtimeListener)
    this.listeners.set(channel, set)
    this.subscribe(channel).catch(() => {})
    return () => { this.listeners.get(channel)?.delete(listener as RealtimeListener) }
  }

  /** @inheritdoc */
  async members (_channel: string): Promise<PresenceMember[]> {
    // Presence is a server concern; the client tracks none locally.
    return []
  }

  /**
   * Subscribe the connection to a channel on the server.
   *
   * The channel is remembered: every time the connection comes back, it is asked for again.
   *
   * @param channel - The channel.
   */
  async subscribe (channel: string): Promise<void> {
    this.channels.add(channel)

    // Not open yet: opening replays every channel remembered, this one included.
    if (!this.ready) { return await this.connect() }

    this.write({ type: 'subscribe', channel })
  }

  /**
   * Unsubscribe the connection from a channel on the server.
   *
   * @param channel - The channel.
   */
  async unsubscribe (channel: string): Promise<void> {
    this.channels.delete(channel)

    // Not open: the server holds no membership for this connection, and none will be asked for again.
    if (this.ready) { this.write({ type: 'unsubscribe', channel }) }
  }

  /**
   * Close the connection, and stop trying to reconnect.
   *
   * Nothing is left behind: no socket, no waiting retry. A later `connect()` starts over.
   */
  close (): void {
    this.wanted = false
    this.attempt = 0
    this.clearTimer()
    this.abort?.(new RealtimeError(`The realtime client was closed before it connected to ${this.options.url}.`))
    this.abort = undefined

    const socket = this.socket
    this.socket = undefined
    this.ready = false
    if (typeof socket?.close === 'function') { socket.close() }
  }

  /**
   * Serialize and send a frame (connecting first if needed).
   *
   * @param frame - The frame.
   */
  private async send (frame: Frame): Promise<void> {
    await this.connect()
    this.write(frame)
  }

  /**
   * Write a frame to the open socket.
   *
   * @param frame - The frame.
   * @throws {RealtimeError} When the socket cannot take it (it is closing).
   */
  private write (frame: Frame): void {
    try {
      this.socket.send(JSON.stringify(frame))
    } catch (cause) {
      throw new RealtimeError(`The realtime connection to ${this.options.url} is not open.`, { cause: cause instanceof Error ? cause : undefined })
    }
  }

  /**
   * Deliver an incoming raw payload to the local listeners.
   *
   * @param raw - The raw message data.
   */
  private deliver (raw: unknown): void {
    let message: RealtimeMessage
    try {
      message = JSON.parse(typeof raw === 'string' ? raw : String(raw)) as RealtimeMessage
    } catch {
      return
    }
    for (const listener of this.listeners.get(message.channel) ?? []) { void listener(message) }
    for (const listener of this.listeners.get(ALL_CHANNELS) ?? []) { void listener(message) }
  }

  /**
   * One attempt to connect. A failure schedules the next one, when reconnection is on, and is thrown.
   *
   * @throws {RealtimeError} When there is no WebSocket implementation, or the attempt fails.
   */
  private async tryOnce (): Promise<void> {
    try {
      // No implementation, or an endpoint the constructor refuses, is a mistake to be told about, not a
      // flaky network to retry: it fails at once and schedules nothing.
      const WebSocketImpl = await this.resolveWebSocket()
      if (!this.wanted) { throw new RealtimeError(`The realtime client was closed before it connected to ${this.options.url}.`) }
      const socket = new WebSocketImpl(this.options.url, this.options.protocols)
      this.socket = socket

      try {
        await this.open(socket)
        this.attempt = 0
      } catch (error) {
        this.retryLater()
        throw error
      }
    } finally {
      this.attempting = undefined
    }
  }

  /**
   * The error an attempt that did not reach `open` ends with.
   *
   * @param cause - What the socket reported, when it reported anything.
   * @returns A {@link RealtimeError} naming the endpoint and, when known, why.
   */
  private connectFailure (cause?: unknown): Error {
    return new RealtimeError(`Could not connect to ${this.options.url}${detail(cause)}.`, { cause: cause instanceof Error ? cause : undefined })
  }

  /**
   * Wait for a socket to be ready: open, and the channels asked for again.
   *
   * @param socket - The socket just created.
   * @returns A promise that resolves on `open`, and rejects if the socket fails or closes first.
   */
  private async open (socket: any): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.abort = reject

      // Only ever called for the socket that is current: every handler checks that first.
      const fail = (cause?: unknown): void => {
        this.socket = undefined
        reject(this.connectFailure(cause))
      }

      const onOpen = (): void => {
        if (socket !== this.socket) { return }
        try {
          for (const channel of this.channels) { socket.send(JSON.stringify({ type: 'subscribe', channel })) }
        } catch (cause) {
          fail(cause)
          return
        }
        this.ready = true
        this.abort = undefined
        resolve()
      }

      const onMessage = (data: unknown): void => {
        if (socket === this.socket) { this.deliver((data as { data?: unknown })?.data ?? data) }
      }

      // A failure before the socket opened is reported by `close` as much as by `error`; after it, the
      // `close` that follows is what tells the client the connection is gone.
      const onError = (cause?: unknown): void => { if (!this.ready && socket === this.socket) { fail(cause) } }

      const onClose = (event?: unknown): void => {
        if (socket !== this.socket) { return }
        if (!this.ready) { fail(event); return }
        this.socket = undefined
        this.ready = false
        this.retryLater()
      }

      if (typeof socket.on === 'function') {
        socket.on('open', onOpen)
        socket.on('message', onMessage)
        socket.on('error', onError)
        socket.on('close', onClose)
      } else {
        socket.onopen = onOpen
        socket.onmessage = onMessage
        socket.onerror = onError
        socket.onclose = onClose
      }
    })
  }

  /**
   * Schedule the next attempt, unless reconnection is off, the client was closed, or it gave up.
   *
   * The timer does not keep a Node process alive: a client that is the only thing left running is not
   * a reason for the process to stay.
   */
  private retryLater (): void {
    const backoff = this.backoff()

    if (backoff === undefined || !this.wanted || this.timer !== undefined) { return }

    if (this.attempt >= backoff.maxAttempts) {
      this.wanted = false
      this.attempt = 0
      return
    }

    const wait = Math.min(backoff.maxDelay, backoff.initialDelay * backoff.factor ** this.attempt)
    this.attempt++

    this.timer = setTimeout(() => {
      this.timer = undefined
      this.connect().catch(() => {})
    }, wait * (1 - backoff.jitter * Math.random()))
    unref(this.timer)
  }

  /**
   * The reconnection settings with their defaults, or `undefined` when it is turned off.
   *
   * @returns The settings.
   */
  private backoff (): Backoff | undefined {
    const { reconnect } = this.options

    if (reconnect === false) { return undefined }

    const given = typeof reconnect === 'object' ? reconnect : {}

    return {
      initialDelay: Math.max(0, given.initialDelay ?? 500),
      maxDelay: Math.max(0, given.maxDelay ?? 30000),
      factor: Math.max(1, given.factor ?? 2),
      jitter: Math.min(1, Math.max(0, given.jitter ?? 0.5)),
      maxAttempts: given.maxAttempts ?? Infinity
    }
  }

  /**
   * Cancel the waiting retry, if any.
   */
  private clearTimer (): void {
    if (this.timer !== undefined) { clearTimeout(this.timer) }
    this.timer = undefined
  }

  /**
   * Resolve the WebSocket implementation: the explicit one, the global one, else lazy `ws`.
   *
   * @returns The WebSocket constructor.
   * @throws {RealtimeError} When none is available.
   */
  private async resolveWebSocket (): Promise<any> {
    if (this.options.WebSocket !== undefined && this.options.WebSocket !== null) { return this.options.WebSocket }
    if ((globalThis as any).WebSocket !== undefined) { return (globalThis as any).WebSocket }
    return await import('ws').then(resolveModuleDefault).catch(() => {
      throw new RealtimeError('No WebSocket implementation available. On Node install "ws": npm i ws')
    })
  }
}

/**
 * Let a timer go off without keeping a Node process alive (a browser timer has no `unref`).
 *
 * @param timer - The timer.
 */
function unref (timer: unknown): void {
  (timer as { unref?: () => void }).unref?.()
}

/**
 * What a failed attempt says about why, when it says anything: an `Error`'s message, or a close
 * event's code and reason.
 *
 * @param cause - What the socket reported.
 * @returns A short suffix for the message, or an empty string.
 */
function detail (cause: unknown): string {
  const { message, code, reason } = (cause ?? {}) as { message?: unknown, code?: unknown, reason?: unknown }

  if (typeof message === 'string' && message !== '') { return ` (${message})` }
  if (typeof code === 'number') {
    const why = typeof reason === 'string' && reason !== '' ? `: ${reason}` : ''
    return ` (closed with code ${code}${why})`
  }

  return ''
}

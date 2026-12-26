import {
  Adapter,
  ILogger,
  IBlueprint,
  IncomingEvent,
  LoggerResolver,
  OutgoingResponse,
  RawResponseOptions,
  AdapterEventBuilder,
  IncomingEventOptions,
  defaultLoggerResolver,
  AdapterEventHandlerType
} from '@stone-js/core'
import {
  WsServer,
  WsSocket,
  RawWsEvent,
  RawWsResponse,
  WsServerFactory,
  NodeWsExecutionContext,
  NodeWsAdapterContext
} from './declarations'
import { parseFrame, resolveWebSocketServer } from './utils'
import { RawResponseWrapper } from './RawResponseWrapper'
import { NodeWsAdapterError } from './errors/NodeWsAdapterError'
import {
  Connection,
  ConnectionStore,
  RealtimeManager,
  eventKey,
  CONNECT,
  DISCONNECT,
  MESSAGE,
  ERROR,
  SUBSCRIBE,
  UNSUBSCRIBE
} from '@stone-js/realtime'

/**
 * Node.js WebSocket adapter for Stone.js.
 *
 * Runs a `ws` server and bridges sockets to `@stone-js/realtime`: each accepted socket becomes a
 * {@link Connection} added to the shared connection store (so `broadcast` reaches it). Every socket
 * event (connect, subscribe, unsubscribe, message, per-channel event, error, disconnect) is
 * normalized into an `IncomingEvent`, keyed by its lifecycle/channel key, and run through the kernel,
 * where the light key-router from `@stone-js/router` routes it to the matching `@On*` gateway method.
 * The connection store stays in the adapter (infrastructure); dispatch is one pattern everywhere.
 *
 * `ws` is an optional peer dependency, imported lazily. The core is never touched: this adapter is
 * pure Integration, normalizing socket causes into intentions.
 */
export class NodeWsAdapter extends Adapter<
RawWsEvent,
RawWsResponse,
NodeWsExecutionContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
NodeWsAdapterContext
> {
  protected readonly url: URL
  protected readonly logger: ILogger
  protected server?: WsServer
  private connectionSeq: number = 0
  private resolvedStore?: ConnectionStore

  /**
   * Create a NodeWsAdapter.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance.
   */
  static create (blueprint: IBlueprint): NodeWsAdapter {
    return new this(blueprint)
  }

  /**
   * @param blueprint - The application blueprint.
   */
  protected constructor (blueprint: IBlueprint) {
    super(blueprint)
    this.url = new URL(blueprint.get('stone.adapter.url', 'ws://localhost:8080'))
    this.logger = blueprint.get<LoggerResolver>('stone.logger.resolver', defaultLoggerResolver)(blueprint)
  }

  /**
   * Start the WebSocket server and wire connection handling.
   *
   * The application is initialized before the server accepts anyone, so the very first socket finds the
   * realtime connection store waiting for it.
   *
   * @returns The running server.
   */
  public async run<ExecutionResultType = WsServer>(): Promise<ExecutionResultType> {
    await this.onStart()
    await this.boot()

    const server = await this.createServer()
    this.server = server

    server.on('connection', (socket: WsSocket) => { this.handleConnection(socket) })
    server.on('error', (error: Error) => { this.logger.error(error.message, { error }) })

    return server as ExecutionResultType
  }

  /**
   * Stop the server and run the stop hooks.
   *
   * A connected client keeps the underlying server open, and a WebSocket client stays connected by
   * definition: `close()` alone therefore never calls back for as long as anyone is listening, which
   * is a realtime server's normal state. Every client is asked to leave with `1001 Going away`, the
   * code a browser reads as "reconnect later", and whoever has not gone by the end of the grace
   * period is dropped. A stop that cannot finish is not a stop.
   */
  public async stop (): Promise<void> {
    await this.executeHooks('onStop')
    await new Promise<void>((resolve) => {
      const server = this.server
      if (server === undefined) { resolve(); return }

      const timer = setTimeout(() => {
        server.clients?.forEach((client: WsSocket) => client.terminate?.())
        resolve()
      }, this.blueprint.get('stone.adapter.shutdownGracePeriod', 10000))

      server.close(() => { clearTimeout(timer); resolve() })
      server.clients?.forEach((client: WsSocket) => client.close?.(1001, 'Server shutting down'))
    })
  }

  /**
   * Validate the runtime context and run the start hooks.
   *
   * @throws {NodeWsAdapterError} When used outside a Node.js context.
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new NodeWsAdapterError('This `NodeWsAdapter` must be used only in a Node.js context.')
    }
    await this.executeHooks('onStart')
  }

  /**
   * Initialize the application once, before the first socket is accepted.
   *
   * A socket registers itself in the realtime connection store the moment it connects, and that store
   * comes from the kernel's service providers, which only run when the kernel initializes. Left to the
   * first event, that was the first socket's own connect: the socket arrived before there was a store
   * to add it to, was never recorded, and so was never a member of a channel nor reached by a broadcast,
   * while every socket after it was. Initializing here, once, puts the store there before anyone can
   * connect. The kernel built for this is discarded like any other: nothing of it is kept between
   * events, what survives is the store, which is the driver's.
   *
   * @throws {IntegrationError} When the event handler cannot be resolved, or a provider cannot register
   * (an unknown realtime driver, say): the server does not start, instead of failing on its first socket.
   */
  protected async boot (): Promise<void> {
    await this.executeEventHandlerHooks('onInit', this.resolveEventHandler())
  }

  /**
   * Create the `ws` server, honouring an injected factory (tests / custom transports).
   *
   * @returns The server.
   * @throws {NodeWsAdapterError} When `ws` is not installed.
   */
  protected async createServer (): Promise<WsServer> {
    const options = this.blueprint.get<Record<string, unknown>>('stone.adapter.server', {})
    const factory = this.blueprint.get<WsServerFactory | undefined>('stone.adapter.serverFactory', undefined)

    if (typeof factory === 'function') {
      return factory({ port: this.resolvePort(), host: this.url.hostname, ...options })
    }

    const WebSocketServer = await import('ws').then(resolveWebSocketServer).catch(() => {
      throw new NodeWsAdapterError('The Node WebSocket adapter requires "ws". Install it: npm i ws')
    })

    return new WebSocketServer({ port: this.resolvePort(), host: this.url.hostname, ...options }) as WsServer
  }

  /**
   * Handle a newly accepted socket: register the connection and wire its events.
   *
   * @param socket - The accepted socket.
   */
  protected handleConnection (socket: WsSocket): void {
    const connection: Connection = {
      id: `conn_${++this.connectionSeq}`,
      send: (message) => { socket.send(JSON.stringify(message)) }
    }

    void this.store()?.add(connection)
    void this.dispatch(socket, connection, CONNECT)

    socket.on('message', (data: unknown) => { void this.handleMessage(socket, connection, data) })
    socket.on('close', () => { void this.handleClose(socket, connection) })
    socket.on('error', (error: Error) => { void this.dispatch(socket, connection, ERROR, error) })
  }

  /**
   * Handle an inbound frame: control frames update presence; every frame is routed through the kernel.
   *
   * @param socket - The originating socket.
   * @param connection - The connection.
   * @param data - The raw payload.
   */
  protected async handleMessage (socket: WsSocket, connection: Connection, data: unknown): Promise<void> {
    const frame = parseFrame(data)

    if (frame === undefined) {
      await this.dispatch(socket, connection, ERROR, new NodeWsAdapterError('Malformed WebSocket frame.'))
      return
    }

    if (frame.type === 'subscribe' && typeof frame.channel === 'string') {
      await this.store()?.subscribe(connection.id, frame.channel)
      await this.dispatch(socket, connection, SUBSCRIBE, frame.channel)
      return
    }

    if (frame.type === 'unsubscribe' && typeof frame.channel === 'string') {
      await this.store()?.unsubscribe(connection.id, frame.channel)
      await this.dispatch(socket, connection, UNSUBSCRIBE, frame.channel)
      return
    }

    await this.dispatch(socket, connection, MESSAGE, frame)
    if (typeof frame.channel === 'string' && typeof frame.event === 'string') {
      await this.dispatch(socket, connection, eventKey(frame.channel, frame.event), frame.payload)
    }
  }

  /**
   * Handle a closed socket: drop the connection and notify gateways.
   *
   * @param socket - The originating socket.
   * @param connection - The connection.
   */
  protected async handleClose (socket: WsSocket, connection: Connection): Promise<void> {
    await this.store()?.remove(connection.id)
    await this.dispatch(socket, connection, DISCONNECT)
  }

  /**
   * Normalize a socket event into an `IncomingEvent` and route it through the kernel.
   *
   * @param socket - The originating socket.
   * @param connection - The connection.
   * @param key - The routing key (a lifecycle key or `event:<channel>:<event>`).
   * @param payload - The payload carried to the handler.
   */
  protected async dispatch (socket: WsSocket, connection: Connection, key: string, payload?: unknown): Promise<void> {
    const rawEvent: RawWsEvent = { 'detail-type': key, detail: payload, connection }

    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const context: NodeWsAdapterContext = {
      rawEvent,
      rawResponse: {},
      rawResponseBuilder,
      incomingEventBuilder,
      executionContext: { server: this.server as WsServer, socket, connectionId: connection.id }
    }

    let eventHandler: AdapterEventHandlerType<IncomingEvent, OutgoingResponse> | undefined

    try {
      eventHandler = this.resolveEventHandler()
      await this.executeEventHandlerHooks('onInit', eventHandler)
      this.sendResponse(socket, await this.sendEventThroughDestination(context, eventHandler))
    } catch (error: any) {
      const builder = await this.handleError(error, context)
      this.sendResponse(socket, await this.buildRawResponse({ ...context, rawResponseBuilder: builder }, eventHandler))
    }
  }

  /**
   * Send a kernel response back to the originating socket when it carries content.
   *
   * @param socket - The socket.
   * @param response - The raw response.
   */
  protected sendResponse (socket: WsSocket, response: RawWsResponse): void {
    if (response?.content !== undefined) {
      socket.send(JSON.stringify(response.content))
    }
  }

  /**
   * The shared connection store the default broadcaster reads, if realtime is enabled.
   *
   * @returns The store, or `undefined`.
   */
  protected store (): ConnectionStore | undefined {
    if (this.resolvedStore !== undefined) { return this.resolvedStore }
    const manager = RealtimeManager.getInstance()
    if (manager === undefined) { return undefined }
    this.resolvedStore = (manager.connection() as { store?: ConnectionStore }).store
    return this.resolvedStore
  }

  /**
   * Resolve the listen port from the configured URL (defaults to 8080).
   *
   * @returns The port.
   */
  protected resolvePort (): number {
    return this.url.port !== '' ? Number(this.url.port) : 8080
  }
}

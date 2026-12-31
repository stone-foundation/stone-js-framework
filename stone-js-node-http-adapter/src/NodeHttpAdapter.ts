import {
  refusalNotice,
  IncomingHttpEvent,
  OutgoingHttpResponse,
  resolveUploadLimits,
  IncomingHttpEventOptions
} from '@stone-js/http-core'
import {
  NodeHttpServer,
  ServerMiddleware,
  NodeHttpServerOptions,
  NodeHttpAdapterContext,
  NodeHttpsServerOptions,
  RawHttpResponseOptions
} from './declarations'
import {
  Adapter,
  ILogger,
  IBlueprint,
  LoggerResolver,
  AdapterEventBuilder,
  defaultLoggerResolver
} from '@stone-js/core'
import chalk from 'chalk'
import connect from 'connect'
import { Duplex } from 'node:stream'
import { networkInterfaces } from 'node:os'
import { createServer as createHttpsServer } from 'node:https'
import { ServerResponseWrapper } from './ServerResponseWrapper'
import { NodeHttpAdapterError } from './errors/NodeHttpAdapterError'
import { createServer, IncomingMessage, ServerResponse, maxHeaderSize, STATUS_CODES } from 'node:http'

/* eslint-disable @typescript-eslint/no-misused-promises */
/**
 * Node.js HTTP Adapter for the Stone.js framework.
 *
 * The `NodeHTTPAdapter` is responsible for integrating a Node.js HTTP/HTTPS server
 * with the Stone.js framework, converting incoming HTTP requests into `IncomingHttpEvent`
 * instances, and processing outgoing responses into the `OutgoingHttpResponse` format.
 *
 * It provides lifecycle hooks for initialization, termination, and error handling,
 * ensuring seamless integration with Stone.js.
 *
 * @template RawEvent - The raw HTTP event type (e.g., `IncomingMessage`).
 * @template RawResponse - The raw HTTP response type (e.g., `ServerResponse`).
 * @template Server - The server instance type (e.g., `NodeHttpServer`).
 * @template IncomingEvent - The Stone.js incoming event type (e.g., `IncomingHttpEvent`).
 * @template IncomingEventOptions - Options for creating an incoming event.
 * @template OutgoingResponse - The outgoing response type (e.g., `OutgoingHttpResponse`).
 * @template Context - The adapter context type (e.g., `NodeHttpAdapterContext`).
 *
 * @extends Adapter
 */
/** Where the server listens when nothing says otherwise. */
const DEFAULT_URL = 'http://localhost:8080'

/** The values of `STONE_PRINT_URLS` that ask the server to announce where it listens. */
const PRINT_URLS_REQUESTS = new Set(['true', '1'])

/** Hostnames that mean every interface. */
const WILDCARD = new Set(['0.0.0.0', '::'])

/**
 * The URL to listen on, with the platform's own instruction honoured.
 *
 * An adapter exists to translate a platform's conventions, and `PORT` is one: Cloud Run, Heroku,
 * Render, Fly, App Runner and Railway all assign a port through the environment and route traffic to
 * it. Nothing in this framework read it, so the default `http://localhost:8080` was used verbatim: an
 * application listened on a port nothing forwarded to, **on an interface nothing outside the
 * container can reach**, and answered no request at all while looking perfectly healthy in
 * development.
 *
 * A declaration wins over the environment, because an application that wrote `stone.adapter.url`
 * said what it meant, **whatever it wrote**: `url: 'http://localhost:8080'` is a declaration like any
 * other, and it is the one the environment used to be allowed to overrule because the value looked
 * like the default. What is told apart is whether the application said anything, not what the words
 * are. The environment is consulted only when it did not, which is exactly the case where nobody has
 * said anything.
 *
 * And when the port comes from the environment, the host becomes every interface unless `HOST` names
 * one: a platform that assigns the port is going to reach the process from outside, and loopback
 * answers nobody there. Locally, where no platform assigns anything, the default stays loopback, so
 * `stone dev` does not put a development server on the network without being asked.
 *
 * @param declared - What the blueprint says, or nothing when the application did not declare a URL.
 * @param env - The environment to read, defaulting to this process's.
 * @returns The URL to listen on.
 */
export function resolveListenUrl (declared: string | undefined, env: Record<string, string | undefined> = process.env): URL {
  if (declared !== undefined) { return new URL(declared) }

  const url = new URL(DEFAULT_URL)
  const host = inUrlForm(env.HOST ?? '')
  const port = env.PORT ?? ''

  if (port !== '') {
    url.port = port
    url.hostname = host !== '' ? host : '0.0.0.0'
  } else if (host !== '') {
    url.hostname = host
  }

  return url
}

/**
 * Whether the options handed to the server carry what a TLS server needs.
 *
 * A certificate and its key, a PFX bundle, or a way to find them per connection. Their presence is
 * the evidence that whoever wrote the configuration meant to serve TLS from this process.
 *
 * @param options - The `stone.adapter.server` options.
 * @returns True when the server could be started as a TLS server.
 */
function hasTlsMaterial (options: Record<string, unknown>): boolean {
  return options.pfx !== undefined ||
    (options.key !== undefined && options.cert !== undefined) ||
    options.SNICallback !== undefined ||
    options.secureContext !== undefined
}

/**
 * A host the way a URL writes it: an IPv6 address goes in brackets.
 *
 * `HOST=::` and `HOST=::1` are what a platform sets for IPv6, and setting `url.hostname` to either
 * is silently ignored, so the variable was read, accepted and changed nothing.
 *
 * @param host - A hostname or an IP address, bracketed or not.
 * @returns The same host, bracketed when it is an unbracketed IPv6 address.
 */
function inUrlForm (host: string): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}

/**
 * What Node answers by itself to a request it cannot parse, by the error it tells apart; every other
 * error is a `400`.
 *
 * Node answers this way only while nobody listens to `clientError`, and the adapter does: it has to
 * write this answer in Node's place, so the table is Node's own (`socketOnError`, in `_http_server`),
 * and the tests compare the bytes with the ones a server nobody listens to writes.
 */
const NODE_CLIENT_ERROR_STATUS = new Map([
  ['HPE_HEADER_OVERFLOW', 431],
  ['HPE_CHUNK_EXTENSIONS_OVERFLOW', 413],
  ['ERR_HTTP_REQUEST_TIMEOUT', 408]
])

/**
 * The bytes Node writes to the socket of a request it refuses: a status line, `Connection: close`,
 * and no body.
 *
 * @param status - The status of the answer.
 * @returns The answer.
 */
function clientErrorAnswer (status: number): Buffer {
  return Buffer.from(`HTTP/1.1 ${status} ${STATUS_CODES[status] as string}\r\nConnection: close\r\n\r\n`, 'ascii')
}

/**
 * Whether a response is already being written to the socket.
 *
 * Writing an answer after the first bytes of another one would corrupt what the client reads, which
 * is why Node does not, and why neither does the adapter.
 *
 * @param socket - The socket of the connection.
 * @returns True when the headers of the response in flight have been sent.
 */
function hasStartedAnswering (socket: Duplex): boolean {
  return (socket as { _httpMessage?: { _headerSent?: boolean } })._httpMessage?._headerSent === true
}

/**
 * A host the way a socket wants it: an IPv6 address without the brackets a URL puts around it.
 *
 * `new URL('http://[::1]:8080').hostname` is `[::1]`, and `server.listen(port, '[::1]')` asks
 * `getaddrinfo` to resolve a host called `[::1]`: the application died at start, with ENOTFOUND, for
 * an address it had written correctly.
 *
 * @param hostname - The hostname of a URL.
 * @returns The host to bind.
 */
function inSocketForm (hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

export class NodeHttpAdapter extends Adapter<
IncomingMessage,
ServerResponse,
NodeHttpServer,
IncomingHttpEvent,
IncomingHttpEventOptions,
OutgoingHttpResponse,
NodeHttpAdapterContext
> {
  protected readonly url: URL
  protected readonly logger: ILogger
  protected readonly server: NodeHttpServer
  private signalHandlersBound = false

  /**
   * Creates a new `NodeHTTPAdapter` instance.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance of `NodeHTTPAdapter`.
   *
   * @example
   * ```typescript
   * const adapter = NodeHTTPAdapter.create(blueprint);
   * await adapter.run();
   * ```
   */
  static create (blueprint: IBlueprint): NodeHttpAdapter {
    return new this(blueprint)
  }

  /**
   * Constructs a `NodeHTTPAdapter` instance.
   *
   * This constructor is protected and is intended to be used via the static `create` method.
   *
   * @param blueprint - The application blueprint for dependency resolution.
   */
  protected constructor (blueprint: IBlueprint) {
    super(blueprint)

    // The URL first: which protocol the server speaks depends on the scheme it was declared with.
    this.url = resolveListenUrl(blueprint.get<string | undefined>('stone.adapter.url'))

    // At startup, not at the first upload: a limit nobody can read must stop the application, it must
    // not wait for a client to find out that the limit was never there.
    resolveUploadLimits(blueprint.get<Record<string, unknown>>('stone.http.files.upload.limits', {}))

    this.server = this.createServer()
    this.logger = blueprint.get<LoggerResolver>('stone.logger.resolver', defaultLoggerResolver)(blueprint)
  }

  /**
   * Starts the HTTP/HTTPS server and listens for incoming requests.
   *
   * @returns A promise that resolves to an ExecutionResultType (usually `NodeHttpServer`) when the server starts successfully.
   *
   * @throws {NodeHttpAdapterError} If the server encounters an error during initialization.
   *
   * @example
   * ```typescript
   * const adapter = NodeHTTPAdapter.create(options);
   * await adapter.run();
   * console.log('Server is running');
   * ```
   */
  public async run<ExecutionResultType = NodeHttpServer>(): Promise<ExecutionResultType> {
    await this.onStart()
    this.warnIfSchemeDisagrees()

    return await new Promise((resolve, reject) => {
      this.server
        .once('error', (error) => reject(error))
        .listen(this.resolvePort(), inSocketForm(this.url.hostname), () => {
          this.printUrls()
          resolve(this.server as ExecutionResultType)
        })
    })
  }

  /**
   * Lifecycle hook for adapter initialization.
   *
   * This method is called during the adapter's startup process and performs tasks
   * such as setting up exception listeners and verifying the runtime environment.
   *
   * @throws {NodeHttpAdapterError} If the adapter is used outside a Node.js context.
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new NodeHttpAdapterError(
        'This `NodeHTTPAdapter` must be used only in Node.js context.'
      )
    }

    this.setupShutdownHook()
    this.setupGlobalErrorHandlers()

    await this.executeHooks('onStart')
  }

  /**
   * Handles incoming HTTP requests and sends them through the adapter's event pipeline.
   *
   * @param rawEvent - The raw HTTP request object.
   * @param rawResponse - The raw HTTP response object.
   * @returns A promise resolving to a ServerResponse (e.g., `ServerResponse`).
   *
   * @protected
   */
  protected async eventListener (rawEvent: IncomingMessage, rawResponse: ServerResponse): Promise<ServerResponse> {
    rawEvent.on('error', (error) => {
      rawResponse.statusCode = 400
      this.logger.error(chalk.red('Error in incoming event.'), { error })
    })

    rawResponse.on('error', (error) => {
      this.logger.error(chalk.red('Error in outgoing response.'), { error })
    })

    const incomingEventBuilder = AdapterEventBuilder.create<IncomingHttpEventOptions, IncomingHttpEvent>({
      resolver: (options) => IncomingHttpEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawHttpResponseOptions, ServerResponseWrapper>({
      resolver: (options) => ServerResponseWrapper.create(rawResponse, options)
    })

    const context: NodeHttpAdapterContext = {
      rawEvent,
      rawResponse,
      rawResponseBuilder,
      incomingEventBuilder,
      executionContext: this.server
    }

    try {
      const eventHandler = this.resolveEventHandler()
      await this.executeEventHandlerHooks('onInit', eventHandler)
      return await this.sendEventThroughDestination(context, eventHandler)
    } catch (error: any) {
      // Once the status line has gone out (a stream that failed halfway), there is no answer left to
      // write: building one throws again, and nothing says why the response was cut. The connection
      // is closed, so the client sees a truncated body rather than one that looks complete.
      if (rawResponse.headersSent) {
        this.logger.error(error?.message ?? 'The response failed after it had started.', { error })
        rawResponse.destroy()
        return rawResponse
      }

      const rawResponseBuilder = await this.handleError(error, context)
      return await this.buildRawResponse({ ...context, rawResponseBuilder })
    }
  }

  /**
   * Creates the HTTP or HTTPS server based on the adapter's configuration.
   *
   * @returns A `NodeHttpServer` instance.
   *
   * @protected
   */
  protected createServer (): NodeHttpServer {
    // Create a connect app to handle server middleware
    const app = connect()

    this
      .blueprint
      .get<ServerMiddleware[]>('stone.adapter.serverMiddleware', [])
      .forEach((middleware) => app.use(middleware))

    app.use(async (message, response) => await this.eventListener(message, response))

    if (this.speaksTls()) {
      const options = this.blueprint.get<NodeHttpsServerOptions>('stone.adapter.server', {})
      return this.hardenServer(createHttpsServer(options, app))
    } else {
      const options = this.blueprint.get<NodeHttpServerOptions>('stone.adapter.server', {})
      return this.hardenServer(createServer(options, app))
    }
  }

  /**
   * Applies denial-of-service hardening to the HTTP(S) server.
   *
   * Sets strict defaults for header count and connection timeouts (Slowloris, socket
   * exhaustion, header floods). Every knob is overridable via `stone.adapter.server`
   * (e.g. `{ headersTimeout: 30000, maxHeadersCount: 60 }`); `maxRequestsPerSocket` is
   * only applied when explicitly configured.
   *
   * @param server - The freshly created server.
   * @returns The hardened server.
   *
   * @protected
   */
  protected hardenServer (server: NodeHttpServer): NodeHttpServer {
    const options = this.blueprint.get<Record<string, number>>('stone.adapter.server', {})

    server.maxHeadersCount = options.maxHeadersCount ?? 100 // default 2000 in Node.
    server.headersTimeout = options.headersTimeout ?? 60_000 // time to receive all headers (Slowloris).
    server.requestTimeout = options.requestTimeout ?? 300_000 // time to receive the full request.
    server.keepAliveTimeout = options.keepAliveTimeout ?? 5_000 // idle keep-alive before closing.

    if (typeof options.maxRequestsPerSocket === 'number') {
      server.maxRequestsPerSocket = options.maxRequestsPerSocket
    }

    server.on('clientError', (error: Error & { code?: string }, socket: Duplex) => this.answerClientError(error, socket))

    return server
  }

  /**
   * Answers a request Node could not parse, exactly as Node does, and says why when it was the
   * headers it refused.
   *
   * Node refuses such a request itself, before any application code sees it, and writes nothing to
   * the log: a client got a `431` and the person who runs the application had no way to know which
   * limit to raise. Listening to `clientError` is the way to know, and **it takes Node's own answer
   * away**, so the answer is written here with the very bytes Node writes (a `431` for the headers,
   * a `413`, a `408`, a `400` for the rest), only on a socket that can be written to and where no
   * response has started, and the connection is closed after it.
   *
   * @param error - The parse error Node raised.
   * @param socket - The socket of the connection the request came on.
   *
   * @protected
   */
  protected answerClientError (error: Error & { code?: string }, socket: Duplex): void {
    if (socket.writable && !hasStartedAnswering(socket)) {
      socket.write(clientErrorAnswer(NODE_CLIENT_ERROR_STATUS.get(String(error.code)) ?? 400))

      if (error.code === 'HPE_HEADER_OVERFLOW') { this.explainHeaderOverflow() }
    }

    socket.destroy(error)
  }

  /**
   * Writes, at the `info` level, which limit refused the headers of a request and how to raise it.
   *
   * Node reports the same error whether the headers are too many or too large, so the line names
   * both limits, and only the one that is not turned off. It carries no header and no value of the
   * request. A line that cannot be written changes nothing: the request has been answered, and a
   * logger that throws must not take down a connection that is already closing.
   *
   * @protected
   */
  protected explainHeaderOverflow (): void {
    try {
      const count = this.server.maxHeadersCount ?? 0
      const size = this.blueprint.get<Record<string, number>>('stone.adapter.server', {}).maxHeaderSize ?? maxHeaderSize
      const tooLarge = `too large (limit stone.adapter.server.maxHeaderSize: ${size} bytes)`

      this.logger.info(refusalNotice({
        status: 431,
        reason: count > 0
          ? `Node itself refused the headers, which are too many (limit stone.adapter.server.maxHeadersCount: ${count}) or ${tooLarge}`
          : `Node itself refused the headers, which are ${tooLarge}`,
        advice: count > 0
          ? `Raise the one that applies with blueprint.set('stone.adapter.server.maxHeadersCount', ${count * 2}) or blueprint.set('stone.adapter.server.maxHeaderSize', ${size * 2}) in a configuration step, and raise stone.http.limits.maxHeaders along with the first one.`
          : `Raise it with blueprint.set('stone.adapter.server.maxHeaderSize', ${size * 2}) in a configuration step.`
      }))
    } catch {
      // Nothing to do: see above.
    }
  }

  /**
   * Sets up global error handlers for uncaught exceptions and unhandled rejections.
   * Ensures critical errors are logged and the process exits safely.
   *
   * @protected
   */
  protected setupGlobalErrorHandlers (): void {
    // Bind global process listeners only once, even if run() is called again (embedded/multi-adapter
    // scenarios), otherwise listeners stack and `process.exit` fires several times.
    if (this.signalHandlersBound) { return }
    this.signalHandlersBound = true

    process
      .on('uncaughtException', (error) => {
        this.logger.error(chalk.red('Uncaught exception detected. Shutting down the server...'), { error })
        // Process state is undefined after an uncaught exception: schedule the hard abort FIRST so
        // shutdown always completes even if the async cleanup never resolves, then best-effort clean.
        setTimeout(() => process.abort(), 1000).unref()
        void this.executeStopHooks().then(() => this.server.close(() => process.exit(1)))
      })
      .on('unhandledRejection', (reason, promise) => {
        this.logger.error(chalk.red('Unhandled promise rejection detected.'), {
          promise: String(promise),
          reason: String(reason)
        })
      })
  }

  /**
   * Runs the `onStop` hooks one after the other, whatever each of them does.
   *
   * A hook that throws is written to the log and the next one runs: the hooks are independent
   * (closing a database, flushing a queue), and one that fails is no reason to leave the others
   * undone, nor to leave the process running. The caller bounds the time they take, since a hook that
   * never returns cannot be made to.
   *
   * @protected
   */
  protected async executeStopHooks (): Promise<void> {
    for (const listener of this.hooks.onStop ?? []) {
      try {
        await listener({ blueprint: this.blueprint })
      } catch (error: any) {
        this.logger.error(`An onStop hook failed, and the shutdown goes on: ${String(error?.message ?? error)}`, { error })
      }
    }
  }

  /**
   * Sets up a shutdown listener to gracefully stop the server on SIGINT/SIGTERM.
   *
   * Graceful means "let the requests in flight finish", not "wait for every socket ever opened".
   * `close()` alone means the latter: a keep-alive connection sitting idle has no request to finish,
   * yet it holds the callback, so `process.exit(0)` never runs. A signalled process then never dies.
   * Whatever sent the signal waits for its own timeout and hard-kills, which is how a rolling deploy
   * turns a graceful shutdown into a killed one and an `onStop` hook becomes a lie.
   *
   * So idle connections are closed immediately, requests in flight get the grace period, and the
   * process exits either way.
   */
  protected setupShutdownHook (): void {
    // Idempotent alongside setupGlobalErrorHandlers (both bind once; see the shared guard flag).
    if (this.signalHandlersBound) { return }

    let shuttingDown = false

    const shutdown = async (): Promise<void> => {
      // A second signal (a Ctrl-C pressed twice, an orchestrator that insists) is already answered by
      // the shutdown that is running: it must not run the hooks a second time.
      if (shuttingDown) { return }
      shuttingDown = true

      // The grace period starts with the signal and covers everything below, the hooks included. It
      // used to start after them, so a hook that never returned (a broker that does not answer) made
      // a signalled process wait for ever, and a slow one stretched the period it was meant to bound.
      setTimeout(() => {
        this.server.closeAllConnections?.()
        process.exit(0)
      }, this.blueprint.get('stone.adapter.shutdownGracePeriod', 10000)).unref()

      await this.executeStopHooks()

      this.server.close(() => process.exit(0))
      this.server.closeIdleConnections?.()
    }

    process
      .on('SIGINT', shutdown)
      .on('SIGTERM', shutdown)
  }

  /**
   * Whether this server speaks TLS.
   *
   * `isSsl` decides when the application set it, in either direction. When it did not, the scheme of
   * the declared URL speaks for it, but only with the evidence beside it: a URL written `https:` and a
   * certificate in `server` is a person who wants HTTPS, and no certificate is a person who may well
   * have written the public address of a server behind a proxy that terminates TLS, which works today
   * and keeps working. That case is not guessed at, it is warned about (see `warnIfSchemeDisagrees`).
   *
   * @returns True when the server is a TLS one.
   */
  private speaksTls (): boolean {
    const isSsl = this.blueprint.get<unknown>('stone.adapter.isSsl')
    if (isSsl !== undefined) { return isSsl === true }

    return this.url.protocol === 'https:' && hasTlsMaterial(this.blueprint.get<Record<string, unknown>>('stone.adapter.server', {}))
  }

  /**
   * Tells, once at start, that the declared URL says `https` and the server does not.
   *
   * A URL written `https:` which the server answers in plain HTTP used to say nothing: whoever
   * followed it got a protocol error from a process that looked perfectly healthy, with no line in
   * any log to explain it. It is not an error, since TLS is often terminated before the process and
   * the URL is then the public address, so it is a sentence that says what is going on and how to
   * get TLS if that is what was meant.
   */
  private warnIfSchemeDisagrees (): void {
    if (this.url.protocol !== 'https:' || this.speaksTls()) { return }

    const reason = this.blueprint.get<unknown>('stone.adapter.isSsl') === false
      ? '"isSsl" is false'
      : '"isSsl" is not set and "server" holds no TLS material'

    this.logger.warn(
      `The URL "${this.url.href}" is an https address, but this server speaks plain HTTP: ${reason}. ` +
      'To serve HTTPS from this process, set "isSsl: true" and give "server" a "key" and a "cert" (or a "pfx"). ' +
      'If TLS is terminated before this process (a proxy, a load balancer), this is expected and the warning can be ignored.'
    )
  }

  /**
   * Whether a tool that started this process asked it to announce where it listens.
   *
   * `stone build --ssg` learns where to crawl from that line, and an application that chose to be
   * silent (`printUrls: false`) must not be one it cannot build. The request lives in the environment
   * of the process the tool started, so it does not change what the application does anywhere else.
   *
   * @returns True when `STONE_PRINT_URLS` asks for the announcement.
   */
  private announcementRequested (): boolean {
    return PRINT_URLS_REQUESTS.has(process.env.STONE_PRINT_URLS ?? '')
  }

  /**
   * Resolve the listen port: the explicit URL port, else the protocol default (443/80) rather
   * than binding a random port when the configured URL omits the port.
   *
   * @returns The port to listen on.
   */
  private resolvePort (): number {
    if (this.url.port !== '') { return Number(this.url.port) }
    return this.url.protocol === 'https:' ? 443 : 80
  }

  /**
   * The port the server is really on.
   *
   * It is the declared one, except for port 0, which means "any free port": there the operating system
   * chose, and only the server knows which. What the adapter announces is what a build or a person
   * connects to, so announcing `0` would be announcing an address nobody can reach.
   *
   * @returns The port the server listens on.
   */
  private boundPort (): number {
    const requested = this.resolvePort()
    if (requested !== 0) { return requested }

    const address = this.server.address()
    return typeof address === 'object' && address !== null ? address.port : requested
  }

  /**
   * Prints the server URLs to the console.
   */
  private printUrls (): void {
    const requested = this.announcementRequested()
    if (!requested && this.blueprint.get('stone.adapter.printUrls') !== true) { return }

    // Only what actually answers. Bound to loopback, the banner used to advertise the machine's LAN
    // address, which returns nothing: it sent whoever tried it looking for a firewall that was not
    // there. The line appears when the server is bound to every interface, and then it is true.
    const onEveryInterface = WILDCARD.has(inSocketForm(this.url.hostname))
    const localUrl = this.announcedUrl(onEveryInterface)
    const networkUrl = onEveryInterface ? this.getNetworkUrl() : undefined

    const banner = `
  ${chalk.green('➜')}  ${chalk.white('Local:')}    ${chalk.blue(localUrl)}${
    networkUrl === undefined
      ? ''
      : `\n  ${chalk.green('➜')}  ${chalk.gray('Network:')}  ${chalk.blue(networkUrl)}`
  }
  ${chalk.green('➜')}  ${chalk.gray('Press CTRL+C to stop')}
      `

    // What a person reads goes through the logger, which is theirs to configure. What a tool asked for
    // does not: the default log level hides everything but errors, and a build that waits for this
    // line cannot be made to depend on it.
    if (requested) {
      process.stdout.write(`${banner}\n`)
    } else {
      this.logger.info(banner)
    }
  }

  /**
   * The scheme the server speaks, which is not always the one the URL was written with.
   *
   * A URL written `https:` with nothing to serve TLS with is a plain HTTP server, and one written
   * `http:` with `isSsl` set is a TLS one (see `speaksTls`). The announcement is what a person or a
   * build follows, so it says what the server answers.
   *
   * @returns The announced scheme.
   */
  private announcedScheme (): 'http:' | 'https:' {
    return this.speaksTls() ? 'https:' : 'http:'
  }

  /**
   * The URL this server can be reached at from this machine, as announced.
   *
   * The declared URL with what is only true at run time put right: the port the operating system
   * chose for port 0, and the scheme the server speaks. Bound to every interface, the declared host
   * is a wildcard nobody can connect to, so it becomes the loopback address that answers: `0.0.0.0`
   * answers IPv4 only, and `localhost` is `::1` first on a good many machines, so `0.0.0.0` is
   * announced as `127.0.0.1`.
   *
   * @param onEveryInterface - Whether the server is bound to a wildcard address.
   * @returns The URL to announce.
   */
  private announcedUrl (onEveryInterface: boolean): string {
    const url = new URL(this.url.href)

    url.protocol = this.announcedScheme()
    url.port = String(this.boundPort())

    if (onEveryInterface) {
      url.hostname = inSocketForm(this.url.hostname) === '0.0.0.0' ? '127.0.0.1' : 'localhost'
      url.pathname = '/'
    }

    return url.href
  }

  /**
   * The address this machine can be reached at from the network, when there is one.
   *
   * Built from the interface rather than by substituting into the configured URL: bound to every
   * interface the hostname is `0.0.0.0`, and a textual replacement of `localhost` found nothing to
   * replace, so the line printed the wildcard address as if it were reachable.
   *
   * @returns The network URL, or nothing when no external interface exists.
   */
  private getNetworkUrl (): string | undefined {
    const interfaces = networkInterfaces()

    for (const key of Object.keys(interfaces)) {
      for (const net of interfaces[key] ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          return `${this.announcedScheme()}//${net.address}:${this.boundPort()}/`
        }
      }
    }
  }
}

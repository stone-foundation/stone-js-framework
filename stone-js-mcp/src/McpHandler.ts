import { McpToolRegistry } from './McpToolRegistry'
import { IBlueprint, IContainer, ILogger } from '@stone-js/core'
import { IncomingHttpEvent, jsonHttpResponse, OutgoingHttpResponse } from '@stone-js/http-core'
import { JSONRPC_ERROR_CODES, McpConfigurationError, McpError } from './errors/McpError'
import { JSONRPC_VERSION, LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from './constants'
import { JsonSchema, McpConfig, McpToolRoute, RouteLike, RouterLike } from './declarations'

/**
 * How many messages one request may carry as a batch, unless the application says otherwise.
 *
 * A batch is a list and every message in it is a tool call, run at once. A single anonymous request
 * of any size would otherwise be as many calls as its body can hold. A client that batches at all
 * sends a handful, and the revision of the protocol that removed batching sends none.
 */
const DEFAULT_MAX_BATCH = 100

/** What a caller is told of a tool that failed in a way its route did not choose to show. */
const GENERIC_TOOL_FAILURE = 'The tool failed.'

/**
 * An argument as text, or nothing when it is not something a path can carry.
 *
 * An object or an array would land in a URL as `[object Object]`, which matches no route and reads
 * like a bug in the agent rather than in the call. Answering nothing leaves the placeholder, and the
 * route then fails to match honestly.
 *
 * @param value - The argument.
 * @returns Its text, or nothing.
 */
function asText (value: unknown): string | undefined {
  if (value === undefined || value === null) { return undefined }
  if (typeof value === 'object') { return undefined }

  return String(value as string | number | boolean | bigint | symbol)
}

/**
 * An origin as it is compared: lower case, without a trailing slash.
 *
 * @param origin - An origin, as a header or the configuration writes it.
 * @returns The comparable form.
 */
function normalizeOrigin (origin: string): string {
  const text = String(origin).trim().toLowerCase()
  let end = text.length
  // A scan, not `/\/+$/`: a long run of slashes followed by another character makes that quadratic.
  while (end > 0 && text[end - 1] === '/') { end-- }
  return text.slice(0, end)
}

/**
 * The host (with its port, when it is not the default one) an `Origin` header names.
 *
 * @param origin - The header's value.
 * @returns The host, or nothing when the value is not the origin of a web page (`null`, a path, a scheme
 *   that is not `http` or `https`, text).
 */
function hostOfOrigin (origin: string): string | undefined {
  try {
    const { protocol, host, pathname, username, password } = new URL(origin)

    return (protocol === 'http:' || protocol === 'https:') && pathname === '/' && username === '' && password === ''
      ? host
      : undefined
  } catch {
    return undefined
  }
}

/** One JSON-RPC message, as it arrives. */
interface JsonRpcMessage {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

/**
 * The endpoint an agent talks to.
 *
 * **It is one POST route.** No socket, no event stream, no session. A client posts JSON-RPC, the
 * server answers JSON, the connection closes. That is a complete and conformant MCP server for a
 * surface that never pushes, and it is why this runs unchanged on a long-lived Node server, on a
 * Lambda, or at the edge: there is nothing to keep open.
 *
 * A stream would only be needed for the things a server sends unprompted, progress on a long tool
 * or a server-initiated sampling request. An API exposing its own routes as tools sends none of
 * them, so requiring a stream would buy nothing and cost every deployment that cannot hold one.
 */
export class McpHandler {
  private readonly blueprint: IBlueprint
  private readonly container?: IContainer
  private readonly registry: McpToolRegistry

  /**
   * @param dependencies - Auto-wired services.
   */
  constructor ({ blueprint, container }: { blueprint: IBlueprint, container?: IContainer }) {
    this.blueprint = blueprint
    this.container = container
    this.registry = new McpToolRegistry({ blueprint, container })
  }

  /**
   * Answer one MCP request.
   *
   * @param event - The incoming event.
   * @returns The response.
   */
  async handle (event: IncomingHttpEvent): Promise<OutgoingHttpResponse> {
    const refusedOrigin = this.refuseOrigin(event)
    if (refusedOrigin !== undefined) { return refusedOrigin }

    const payload = event.getBody<unknown>() ?? {}

    // A batch is a list, and every reply is one too. The revision that removed batching simply
    // never sends a list, so answering both costs nothing and refuses nobody, up to a size.
    if (Array.isArray(payload)) {
      if (payload.length > this.maxBatch()) { return this.refuseBatch(payload.length) }

      const replies = (await Promise.all(payload.map(async (m) => await this.answer(m as JsonRpcMessage, event))))
        .filter((reply) => reply !== undefined)

      return replies.length === 0 ? this.accepted() : jsonHttpResponse(replies, 200)
    }

    const reply = await this.answer(payload as JsonRpcMessage, event)

    return reply === undefined ? this.accepted() : jsonHttpResponse(reply, 200)
  }

  /**
   * One message answered, or nothing when it was a notification.
   *
   * A JSON-RPC message with no `id` is a notification: it expects no reply, and answering one
   * anyway is how a client ends up waiting for a correlation that never comes.
   *
   * @param message - The message.
   * @param event - The request it arrived on.
   * @returns The reply, or nothing.
   */
  private async answer (message: JsonRpcMessage, event: IncomingHttpEvent): Promise<unknown> {
    const isNotification = message.id === undefined || message.id === null

    try {
      const result = await this.route(message, event)

      return isNotification ? undefined : { jsonrpc: JSONRPC_VERSION, id: message.id, result }
    } catch (error: any) {
      if (isNotification) { return undefined }

      const code = error instanceof McpError ? error.jsonRpcCode : JSONRPC_ERROR_CODES.internalError

      this.logger()?.error?.('[@stone-js/mcp] a message could not be answered', {
        method: message.method,
        reason: error?.message
      })

      return {
        jsonrpc: JSONRPC_VERSION,
        id: message.id,
        // A protocol error and a setup error are worded by this module, for whoever reads them.
        // Anything else is the application failing, and what it says (a host, a query, a credential
        // in a connection string) is not the caller's.
        error: { code, message: error instanceof McpError || error instanceof McpConfigurationError ? error.message : 'Internal error' }
      }
    }
  }

  /**
   * What each method answers.
   *
   * @param message - The message.
   * @param event - The request it arrived on.
   * @returns The result.
   * @throws {McpError} When the method is unknown or its params are not usable.
   */
  private async route (message: JsonRpcMessage, event: IncomingHttpEvent): Promise<unknown> {
    switch (message.method) {
      case 'initialize':
        return this.initialize(message.params)
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return {}
      case 'ping':
        return {}
      case 'tools/list':
        return { tools: (await this.listed(event)).map(({ tool }) => tool) }
      case 'tools/call':
        return await this.call(message.params, event)
      default:
        throw new McpError(`Unknown method: ${String(message.method)}`, {
          jsonRpcCode: JSONRPC_ERROR_CODES.methodNotFound
        })
    }
  }

  /**
   * What this server is, and which revision of the protocol it will speak.
   *
   * The client's revision is echoed when this server knows it; otherwise the newest one it knows is
   * offered and the client decides. Answering a revision nobody asked for without saying so is how
   * two conformant halves end up disagreeing about the shape of a message.
   *
   * @param params - What the client sent.
   * @returns The server's half of the handshake.
   */
  private initialize (params?: Record<string, unknown>): unknown {
    const asked = params?.protocolVersion
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(asked as any)
      ? asked
      : LATEST_PROTOCOL_VERSION

    const options = this.options()

    return {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: options.name ?? this.blueprint.get<string>('stone.name', 'stone-app'),
        version: options.version ?? '0.0.0'
      },
      ...(options.instructions !== undefined ? { instructions: options.instructions } : {})
    }
  }

  /**
   * Run a tool, which means dispatching a real request to the route behind it.
   *
   * This is the whole security model, and it is deliberately not a model at all: the call goes
   * through the router, so the route's own chain runs. Rate limit, authentication, authorization,
   * validation, in the order they already run for a human. A module that called the handler directly
   * would turn every annotated route into a way around its own guard, and nothing would report it.
   *
   * The caller's headers travel with it, so the bearer an agent was given is the bearer the route
   * authenticates. An agent acts for someone; that someone is the principal.
   *
   * @param params - What the client sent.
   * @param event - The request it arrived on.
   * @returns The tool result.
   * @throws {McpError} When the arguments are unusable or the tool does not exist.
   */
  private async call (params: Record<string, unknown> | undefined, event: IncomingHttpEvent): Promise<unknown> {
    const name = params?.name

    if (typeof name !== 'string') {
      throw new McpError('A tool call must name the tool to call.', {
        jsonRpcCode: JSONRPC_ERROR_CODES.invalidParams
      })
    }

    const args = params?.arguments ?? {}

    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      throw new McpError('Tool arguments must be an object.', {
        jsonRpcCode: JSONRPC_ERROR_CODES.invalidParams
      })
    }

    const found = await this.registry.find(name, event)

    if (found === undefined) {
      // Unknown tool is a protocol error: the agent asked for something that is not on the list it
      // was given, so there is no result to report, only a mistaken message.
      throw new McpError(`Unknown tool: ${name}`, { jsonRpcCode: JSONRPC_ERROR_CODES.invalidParams })
    }

    try {
      const result = await this.dispatch(found, args as Record<string, unknown>, event)

      return this.toolResult(result, found.tool.outputSchema)
    } catch (error: any) {
      // A tool that fails is a **result**, not a protocol error. An agent reads it, explains it and
      // tries something else; a JSON-RPC error would end the exchange over something recoverable,
      // and a refused authorization is exactly that.
      this.logger()?.warn('[@stone-js/mcp] a tool call failed', { tool: name, reason: error?.message })

      return {
        content: [{ type: 'text', text: this.reasonShown(error) }],
        isError: true
      }
    }
  }

  /**
   * What a caller is told of a tool that failed.
   *
   * The words of an error that carries a client status (400 to 499) are shown: the route chose them
   * for a client, they are what its HTTP endpoint answers, and an agent needs them to explain a
   * refusal and try something else. Anything else (a plain `Error`, a status of 500 or more) is the
   * application failing, and its text is not for a caller who may be anonymous: it can name a host,
   * a query, a credential. The caller is told the tool failed, and the reason is in the log, next
   * to the tool.
   *
   * @param error - What the route threw.
   * @returns The text of the result.
   */
  private reasonShown (error: any): string {
    const status = error?.statusCode

    return typeof status === 'number' && status >= 400 && status < 500 && typeof error?.message === 'string' && error.message !== ''
      ? error.message
      : GENERIC_TOOL_FAILURE
  }

  /**
   * How many messages a batch may hold.
   *
   * @returns The limit: the application's when it is a count, the default otherwise.
   */
  private maxBatch (): number {
    const asked = this.options().maxBatch

    return typeof asked === 'number' && (Number.isInteger(asked) || asked === Infinity) && asked >= 0 ? asked : DEFAULT_MAX_BATCH
  }

  /**
   * Refuse a batch that is larger than the limit, before any of its messages runs.
   *
   * @param size - How many messages the batch held.
   * @returns The refusal.
   */
  private refuseBatch (size: number): OutgoingHttpResponse {
    const limit = this.maxBatch()

    this.logger()?.info?.(
      `[@stone-js/mcp] refused a batch of ${size} messages: the limit is ${limit} (stone.mcp.maxBatch)`
    )

    return jsonHttpResponse({
      jsonrpc: JSONRPC_VERSION,
      id: null,
      error: {
        code: JSONRPC_ERROR_CODES.invalidRequest,
        message: `A batch holds at most ${limit} messages (stone.mcp.maxBatch).`
      }
    }, 413)
  }

  /**
   * Refuse a request from a browser page whose origin the application did not allow.
   *
   * Only a request that carries an `Origin` header is judged, and a browser always sends one on a
   * request it makes for a page; an agent or an SDK does not, and is not affected.
   *
   * An origin is let through when the application lists it (`stone.mcp.allowedOrigins`), or when it
   * is the site that was asked: its host (and port) is the host of the request. A page the
   * application serves itself calls its own `/mcp` without anything to configure. The host of the
   * request is the one the adapter checked against `stone.http.hosts.trusted`, not the raw header.
   *
   * @param event - The request.
   * @returns The refusal, or nothing when the request may go on.
   */
  private refuseOrigin (event: IncomingHttpEvent): OutgoingHttpResponse | undefined {
    const origin = event.getHeader<string | undefined>('origin')

    if (origin === undefined || origin === '') { return undefined }

    const allowed = [this.options().allowedOrigins ?? []].flat().map(normalizeOrigin)

    if (allowed.includes('*') || allowed.includes(normalizeOrigin(origin))) { return undefined }
    if (hostOfOrigin(origin) === event.host) { return undefined }

    this.logger()?.info?.(
      `[@stone-js/mcp] refused a request from the origin ${origin}: list it in stone.mcp.allowedOrigins if it is a page you trust`
    )

    return jsonHttpResponse({
      jsonrpc: JSONRPC_VERSION,
      id: null,
      error: {
        code: JSONRPC_ERROR_CODES.invalidRequest,
        message: 'This origin is not allowed to call the endpoint (stone.mcp.allowedOrigins).'
      }
    }, 403)
  }

  /**
   * Put the tool call to the router, as the request it becomes.
   *
   * @param found - The tool and its route.
   * @param args - The arguments the agent sent.
   * @param event - The request it arrived on.
   * @returns Whatever the route answered.
   */
  private async dispatch (
    found: McpToolRoute,
    args: Record<string, unknown>,
    event: IncomingHttpEvent
  ): Promise<unknown> {
    const response: any = await this.router().dispatch(this.callEvent(found, args, event))

    return response?.content ?? response
  }

  /**
   * The tools the caller can reach, which is what `tools/list` answers.
   *
   * A tool the route would refuse the caller before any handler runs is not worth listing: its name,
   * its description and the shape of its arguments are what the route keeps from a caller it will not
   * serve. The call still goes through the route, whatever was listed, so this narrows what is
   * advertised and decides nothing about what is allowed.
   *
   * @param event - The request being answered, which is who is asking.
   * @returns The tools, in the order the router holds their routes.
   */
  private async listed (event: IncomingHttpEvent): Promise<McpToolRoute[]> {
    const tools = await this.registry.tools(event)

    return await this.registry.reachableBy(tools, (found) => this.probe(found, event))
  }

  /**
   * The request a tool would receive if this caller called it with no arguments.
   *
   * What a route guard reads is the route, the caller's claims and ability, and, for a policy, the
   * event: so the guard is asked on an event shaped like the call's, and the handler is never run.
   *
   * @param found - The tool and its route.
   * @param event - The request being answered.
   * @returns The event to put to the route's guards.
   */
  private probe (found: McpToolRoute, event: IncomingHttpEvent): IncomingHttpEvent {
    // The router binds the route to the event before it runs a route middleware, and a guard finds
    // what its route declares through that, so the probe is bound the same way.
    return this.callEvent(found, {}, event).setRouteResolver(() => found.route as any)
  }

  /**
   * The request a tool call becomes.
   *
   * Path parameters are filled from the arguments; what remains travels as a body when the method
   * carries one and as a query when it does not, which is where the route would look for it anyway.
   *
   * @param found - The tool and its route.
   * @param args - The arguments the agent sent.
   * @param event - The request it arrived on.
   * @returns The event the router dispatches.
   */
  private callEvent (found: McpToolRoute, args: Record<string, unknown>, event: IncomingHttpEvent): IncomingHttpEvent {
    const { path, rest } = this.fillPath(found.route, args)
    const method = (found.route.getOption<string>('method') ?? 'GET').toUpperCase()
    const carriesBody = ['POST', 'PUT', 'PATCH'].includes(method)
    const url = new URL(path, event.url ?? 'http://localhost')
    const query = new URLSearchParams()

    if (!carriesBody) {
      for (const [key, value] of Object.entries(rest)) {
        query.set(key, String(value))
        url.searchParams.set(key, String(value))
      }
    }

    const inner = IncomingHttpEvent.create({
      url,
      method: method as any,
      // The same source, because it is the same request: nothing about where this came from changed
      // when the agent named a tool instead of a path.
      source: event.source,
      ip: event.ip ?? '127.0.0.1',
      // The caller's own headers and cookies, so the route authenticates the agent's principal
      // rather than nobody. Everything the route trusts about a request, it still trusts about this
      // one. The locale travels too, so a tool answers in the language the caller asked for.
      headers: event.headers as any,
      cookies: event.cookies,
      locale: event.locale,
      // What the kernel already established about this request before the agent named a tool:
      // who the caller is (`auth`), what they may do (`ability`), their locale and translator.
      // The inner event goes straight to the router, so none of the kernel's middleware runs on
      // it again, and a route that requires a principal or an ability would otherwise find nobody
      // and refuse a valid caller, or, for a policy that refuses by identity, admit a refused one.
      metadata: { ...event.metadata },
      // The event reads its query from `queryString`, not from the URL, so both are set: the URL is
      // what the router matches, the string is what the handler reads.
      ...(carriesBody ? { body: rest } : { queryString: query.toString() })
    })

    // The principal itself travels with its metadata: `getUser()` reads the resolver, not the claims.
    inner.setUserResolver(event.getUserResolver())

    return inner
  }

  /**
   * The route's path with its parameters filled in, and what the arguments still hold.
   *
   * @param route - The route.
   * @param args - The arguments.
   * @returns The path and the remaining arguments.
   */
  private fillPath (route: RouteLike, args: Record<string, unknown>): { path: string, rest: Record<string, unknown> } {
    const rest = { ...args }

    const path = (route.getOption<string>('path') ?? '/').replace(/:(\w+)\??(\([^)]*\))?/g, (match, name: string) => {
      const value = asText(rest[name])

      // An argument the agent did not send leaves its placeholder: the route then fails to match and
      // the agent is told, where substituting an empty string would call a different endpoint.
      if (value === undefined) { return match }

      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete rest[name]

      return encodeURIComponent(value)
    })

    return { path, rest }
  }

  /**
   * What the route answered, in the shape a tool result takes.
   *
   * Text always, because every client can read it. `structuredContent` as well when the tool
   * promised a shape: sending a structured result nobody was told to expect is how a client ends up
   * validating against a schema that does not exist.
   *
   * @param result - What the route answered.
   * @param outputSchema - The shape the tool declared, if any.
   * @returns The tool result.
   */
  private toolResult (result: unknown, outputSchema?: JsonSchema): unknown {
    const text = typeof result === 'string' ? result : JSON.stringify(result ?? null)
    const structured = outputSchema !== undefined && typeof result === 'object' && result !== null && !Array.isArray(result)

    return {
      content: [{ type: 'text', text }],
      ...(structured ? { structuredContent: result } : {})
    }
  }

  /** A notification is acknowledged, not answered. */
  private accepted (): OutgoingHttpResponse {
    return jsonHttpResponse(undefined, 202)
  }

  /** The router, which is what makes a tool call a real request. */
  private router (): RouterLike {
    return this.container?.make<RouterLike>('router') as RouterLike
  }

  /** The `stone.mcp` bucket. */
  private options (): McpConfig {
    return this.blueprint.get<McpConfig>('stone.mcp', {})
  }

  /** The logger, when one is bound. */
  private logger (): ILogger | undefined {
    return this.container?.has?.('logger') === true ? this.container.make<ILogger>('logger') : undefined
  }
}

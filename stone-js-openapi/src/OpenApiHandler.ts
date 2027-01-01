import { OpenApiGenerator } from './OpenApiGenerator'
import { RouterLike } from './fromRouter'
import { IBlueprint, IContainer, IncomingEvent } from '@stone-js/core'
import { swaggerUiHtml, SwaggerUiOptions } from './serve'
import { OpenApiDocument, OpenApiInfo, OpenApiRoute } from './declarations'

/**
 * Options for the served contract, read from `stone.openapi`.
 */
export interface OpenApiServeOptions {
  /** Document metadata (title, version, description). */
  info?: OpenApiInfo
  /**
   * Where the contract is served, and how the routes that serve it are protected.
   *
   * A string is the path of the JSON document. An object names the two routes: `json` for the document
   * (default `/openapi.json`) and `docs` for the explorer (default `/docs`). Each is a path, `false` to
   * not serve that one (`docs: false` serves the machine-readable contract alone, which is what you want
   * when the explorer is hosted elsewhere), or an object: its `path`, and whatever else a route takes
   * (`auth`, `authz`, `rateLimit`, `middleware`), so the route is protected like any other and by no
   * option of this module's own.
   *
   * Public by default, because the specification of an API is what its clients are written from. Say
   * otherwise here:
   *
   * ```ts
   * blueprint.set('stone.openapi.route', { json: { auth: true }, docs: { auth: true } })
   * ```
   */
  route?: string | OpenApiRouteOptions
  /**
   * Routes to describe by hand.
   *
   * Rarely needed: the contract derives itself from the router. Anything declared here is added on
   * top of what was derived, for an endpoint the router does not own.
   */
  routes?: OpenApiRoute[]

  /**
   * The security scheme name a protected route requires. Default `'bearerAuth'`.
   */
  securityScheme?: string

  /**
   * Stop deriving from the router and describe only what `routes` declares.
   *
   * Off by default, because deriving is the point.
   */
  deriveFromRouter?: boolean
  /** A pre-built document, when the application assembles its own. */
  document?: OpenApiDocument
  /** Swagger UI rendering options. */
  swaggerUi?: SwaggerUiOptions
  /** Server URLs to advertise. Omitted, the URL of the request that asked is used. */
  servers?: Array<{ url: string, description?: string }>
}

/**
 * One of the two routes of the contract: a path, `false` to leave it out, or a path with the options
 * any route takes.
 */
export type OpenApiRouteSetting = string | false | ({ path?: string } & Record<string, unknown>)

/**
 * The two routes of the contract (`stone.openapi.route`, in its object form).
 */
export interface OpenApiRouteOptions {
  /** The JSON document. Defaults to `/openapi.json`. */
  json?: OpenApiRouteSetting
  /** The explorer. Defaults to `/docs`. */
  docs?: OpenApiRouteSetting
}

/**
 * A route of the contract, as it is registered: its path and what else its definition carries.
 */
export interface ContractRoute {
  path: string
  options: Record<string, unknown>
}

/**
 * Read `stone.openapi.route` into the routes to register.
 *
 * @param route - The `stone.openapi.route` value.
 * @returns The document route and the explorer route, each absent when it was set to `false`.
 */
export function resolveContractRoutes (route: OpenApiServeOptions['route']): { json?: ContractRoute, docs?: ContractRoute } {
  const { json, docs }: OpenApiRouteOptions = typeof route === 'string' ? { json: route } : route ?? {}

  return { json: settle(json, DEFAULT_SPEC_PATH), docs: settle(docs, DEFAULT_DOCS_PATH) }
}

/**
 * One route setting, with its default.
 *
 * @param setting - What the application wrote for the route.
 * @param fallback - The default path.
 * @returns The route, or `undefined` when it is turned off.
 */
function settle (setting: OpenApiRouteSetting | undefined, fallback: string): ContractRoute | undefined {
  if (setting === false) { return undefined }
  if (setting === undefined) { return { path: fallback, options: {} } }
  if (typeof setting === 'string') { return { path: setting, options: {} } }

  const { path, ...options } = setting

  return { path: path ?? fallback, options }
}

/**
 * Serves the OpenAPI contract and its explorer.
 *
 * The document is assembled per request rather than once at boot, because the server URL it
 * advertises must be the host that answered: the same artefact runs behind a local port, a load
 * balancer and an API Gateway stage, and a URL frozen at build time is wrong for at least two of
 * them. Configuration wins when it declares `servers` explicitly.
 */
export class OpenApiHandler {
  private readonly blueprint: IBlueprint
  private readonly container?: IContainer

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ blueprint, container }: { blueprint: IBlueprint, container?: IContainer }) {
    this.blueprint = blueprint
    this.container = container
  }

  /**
   * Serve the OpenAPI JSON document.
   *
   * @param event - The incoming event.
   * @returns The document.
   */
  spec (event: IncomingEvent): OpenApiDocument {
    const options = this.options()

    if (options.document !== undefined) { return options.document }

    const generator = OpenApiGenerator.create(
      options.info ?? { title: 'API', version: '1.0.0' },
      // A schema that could not be described leaves a gap in the document; the gap is logged rather
      // than served, for the same reason as the derivation above.
      ({ what, reason }) => {
        console.warn(`[@stone-js/openapi] ${what} could not be described — ${reason}`)
      }
    )

    for (const server of options.servers ?? [{ url: this.originOf(event) }]) {
      generator.addServer(server.url, server.description)
    }

    if (options.deriveFromRouter !== false) {
      generator.addRouter(this.router(), {
        schemas: this.blueprint.get<Record<string, unknown>>('stone.validation.schemas', {}),
        // The same registry the runtime projects through, so a route naming a resource documents the
        // response it will actually send.
        resources: this.blueprint.get<Record<string, unknown>>('stone.resources.registry', {}),
        fragmentParam: this.blueprint.get<string>('stone.resources.params.fragment', 'view'),
        securityScheme: options.securityScheme,
        // Served on request, so a skipped derivation goes to the log rather than to the response.
        onSkipped: ({ route, concern, reason }) => {
          console.warn(`[@stone-js/openapi] ${route}: ${concern} not documented — ${reason}`)
        },
        // The request already runs inside the container, so a schema class whose rules need i18n
        // gets i18n, and the contract is complete rather than partial. Reaching here at all means a
        // router was resolved, so a container exists.
        resolve: (target: any) => this.container?.resolve?.(target, true)
      })
    }

    return generator.addRoutes(options.routes ?? []).build()
  }

  /**
   * Serve the API explorer.
   *
   * @param event - The incoming event.
   * @returns The HTML page.
   */
  docs (event: IncomingEvent): string {
    const options = this.options()
    return swaggerUiHtml(this.specUrl(options), {
      title: options.info?.title,
      ...options.swaggerUi
    })
  }

  /**
   * Where the document is actually served.
   *
   * Not the same thing as where it was declared. A router carrying a prefix serves `/openapi.json` at
   * `/v1/openapi.json`, and the explorer printed the declared path, so the page asked for a URL that
   * answered 404. Writing the prefix into the path did not help either: the router applied its own
   * on top, and the document moved to `/v1/v1/openapi.json`.
   *
   * So the router is asked, by the name the route was registered under. A declared `swaggerUi.specUrl`
   * still wins, for a document hosted somewhere else entirely, and the declared path remains the
   * fallback when no router can answer.
   *
   * @param options - The `stone.openapi` bucket.
   * @returns The URL the explorer should load.
   */
  private specUrl (options: OpenApiServeOptions): string {
    const explicit = options.swaggerUi?.specUrl

    if (typeof explicit === 'string') { return explicit }

    try {
      const generated = this.router().generate?.({ name: 'openapi.spec' })
      if (typeof generated === 'string' && generated.length > 0) { return generated }
    } catch {
      // No router, or no such route: the declared path is the honest answer, and `spec` would have
      // failed long before the explorer did.
    }

    return resolveContractRoutes(options.route).json?.path ?? DEFAULT_SPEC_PATH
  }

  /**
   * The application's router.
   *
   * No router means no routes, and no routes means there is no contract to publish. That is not a
   * degraded case to paper over with an empty document, so it fails and says what to do.
   *
   * @returns The router.
   * @throws {TypeError} When no router is bound.
   */
  private router (): RouterLike {
    const router = this.container?.has?.('router') === true
      ? this.container.make<RouterLike>('router')
      : undefined

    if (router?.getRoutes === undefined) {
      throw new TypeError(
        'Cannot publish an OpenAPI contract without a router: there are no routes to describe. ' +
        'Enable the router on the application with `@Routing()`, or with `routerBlueprint` on the ' +
        'manifest. To publish a hand-written document instead, set `stone.openapi.document`, or ' +
        '`stone.openapi.deriveFromRouter` to false and declare `stone.openapi.routes` yourself.'
      )
    }

    return router
  }

  /** The `stone.openapi` bucket. */
  private options (): OpenApiServeOptions {
    return this.blueprint.get<OpenApiServeOptions>('stone.openapi', {})
  }

  /**
   * The origin of the request that asked for the document.
   *
   * Duck-typed on the event so this module never depends on an HTTP layer: the kernel is agnostic,
   * and so is this handler.
   *
   * The port is the caller's, and an adapter may not have kept it. The Node adapter builds `event.url`
   * from the hostname alone, so the origin read from it names no port and a document fetched from
   * `localhost:8080` advertised `http://localhost`, which is a server nobody listens on. The `Host`
   * header still carries what the caller used, so the port is read from it, and only the port: the
   * hostname stays the one the adapter validated, and a header naming another host is ignored.
   *
   * @param event - The incoming event.
   * @returns The origin, or `/` when the event carries no URL.
   */
  private originOf (event: IncomingEvent): string {
    const { url, headers } = event as unknown as { url?: URL | string, headers?: Record<string, unknown> }
    if (url === undefined) { return '/' }
    try {
      const origin = new URL(String(url))
      if (origin.port === '') { origin.port = portOf(headers?.host, origin.hostname) }
      return origin.origin
    } catch {
      return '/'
    }
  }
}

/**
 * The port a `Host` header names for a given hostname.
 *
 * @param host - The `Host` header, as the caller sent it.
 * @param hostname - The hostname the event's URL carries.
 * @returns The port, or an empty string when the header names none, or names another host.
 */
function portOf (host: unknown, hostname: string): string {
  const [, named, port] = /^(\[[0-9a-f:]+\]|[^:\s]+):(\d{1,5})$/i.exec(typeof host === 'string' ? host.trim() : '') ?? []

  return named?.toLowerCase() === hostname ? port : ''
}

/** Default path of the JSON document. */
export const DEFAULT_SPEC_PATH = '/openapi.json'

/** Default path of the explorer. */
export const DEFAULT_DOCS_PATH = '/docs'

import { HttpCorsConfig } from '../options/HttpConfig'
import { IncomingHttpEvent } from '../IncomingHttpEvent'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'
import { IBlueprint, isNotEmpty, isEmpty, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/**
 * What the policy is for every key the application does not set.
 *
 * The defaults live here, where the policy is read, and not in the HTTP blueprint. A default written
 * into a blueprint is only a default for as long as nothing replaces the bucket: a policy set as one
 * object (`blueprint.set('stone.http.cors', { ... })`, which is the form the documentation and the
 * starters use) replaced it and took the defaults with it, and an adapter blueprint, which spreads
 * the HTTP one, merged the same defaults again on top of whatever `@Cors` had declared below it.
 * Read here, they apply to whatever is left out, however the policy was written.
 *
 * Nothing is allowed by default: with no `origin`, no `Access-Control-Allow-Origin` is sent at all
 * (see `configureOrigin`), so an app that merely installs CORS stays same-origin.
 */
const CORS_DEFAULTS: HttpCorsConfig = {
  origin: [],
  methods: [],
  maxAge: 86400,
  credentials: false,
  exposedHeaders: [],
  allowedHeaders: [],
  successStatus: 204,
  preflightStop: false
}

/**
 * Kernel Middleware for adding Cross-Origin Resource Sharing (CORS) headers to HTTP responses.
 * It allows controlling how clients from different origins can access the server's resources.
 *
 * @template TEvent - Represents the type of the incoming HTTP event.
 * @template UResponse - Represents the type of the outgoing HTTP response.
 * @author Mr. Stone <evensstone@gmail.com>
 */
export class HandleCorsMiddleware {
  private readonly headers: Headers
  private readonly headerVary: string[]
  private readonly blueprint: IBlueprint

  /**
   * Construct an instance of HandleCorsMiddleware.
   *
   * @param blueprint - The configuration blueprint used for managing CORS settings.
   */
  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.headerVary = []
    this.blueprint = blueprint
    this.headers = new Headers()
  }

  /**
   * Handle CORS by modifying the response headers based on the configuration.
   *
   * @param event - The incoming HTTP event.
   * @param next - The next middleware function to continue processing the event.
   * @returns The outgoing HTTP response with CORS headers.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    const options = this.getOptions()
    const response = await next(event)

    this
      .configureCredentials(options)
      .configureExposedHeaders(options)
      .configureOrigin(options, event)

    if (event.isMethod('OPTIONS')) {
      this
        .configureMaxAge(options)
        .configureMethods(options)
        .configureAllowedHeaders(options, event)

      if (options.preflightStop === true && isNotEmpty(response)) {
        // The handler's response is already prepared: its `Content-Type`, `ETag` and `Content-Length`
        // describe a body this answer does not have, and the body itself would follow them onto the
        // wire. The answer to a preflight is the status and the CORS headers, nothing else.
        response
          .addVary(this.headerVary)
          .setHeaders(this.headers)
          .removeHeader(['Content-Type', 'ETag', 'Content-Length'])
          .setContent(undefined)
          .setStatus(options.successStatus ?? 204)

        // A 204 or a 304 has no `Content-Length`, as in every other response the framework prepares.
        response.isEmpty() || response.setHeader('Content-Length', '0')
        return response
      }
    }

    if (isNotEmpty(response)) {
      response
        .addVary(this.headerVary)
        .setHeaders(this.headers)
    }

    return response
  }

  /**
   * Get the CORS options: what the application configured over the defaults.
   *
   * @returns The merged CORS options.
   */
  private getOptions (): Partial<HttpCorsConfig> {
    return { ...CORS_DEFAULTS, ...this.blueprint.get<Partial<HttpCorsConfig>>('stone.http.cors', {}) }
  }

  /**
   * Check if the given origin is allowed based on the provided configuration.
   *
   * @param origin - The origin to check.
   * @param allowedOrigin - The allowed origins configuration.
   * @returns Whether the origin is allowed.
   */
  private isOriginAllowed (origin: string, allowedOrigin: unknown): boolean {
    if (Array.isArray(allowedOrigin)) {
      return allowedOrigin.reduce((prev, curr) => this.isOriginAllowed(origin, curr) || prev, false)
    } else if (typeof allowedOrigin === 'string') {
      return origin === allowedOrigin
    } else {
      return allowedOrigin === undefined
    }
  }

  /**
   * Configure the `Access-Control-Allow-Origin` header based on the event origin and CORS options.
   *
   * @param {origin} HttpCorsConfig - The CORS options.
   * @param event - The incoming event.
   * @returns The middleware instance for method chaining.
   */
  private configureOrigin ({ origin, credentials }: Partial<HttpCorsConfig>, event: IncomingHttpEvent): this {
    // Explicit wildcard: allowed, but never with credentials (browsers reject it, and it would
    // expose credentialed responses to any site). Fail loud on the misconfiguration.
    if (origin === '*') {
      if (credentials === true) {
        throw new Error(
          'CORS misconfiguration: `origin: "*"` cannot be combined with `credentials: true`. ' +
          'List the exact allowed origins instead.'
        )
      }
      this.setHeader('Access-Control-Allow-Origin', '*')
      return this
    }

    // Unconfigured (empty): stay same-origin — emit NO Access-Control-Allow-Origin header so the
    // browser enforces the same-origin policy. An unconfigured app is never opened cross-origin.
    if (isEmpty(origin)) {
      return this
    }

    // A single configured origin.
    if (typeof origin === 'string') {
      this.addVary('Origin').setHeader('Access-Control-Allow-Origin', origin)
      return this
    }

    // An allow-list: reflect the request origin only when it matches; otherwise emit no header.
    const reqOrigin = event.getHeader<string>('origin', '')
    this.addVary('Origin')
    if (isNotEmpty<string>(reqOrigin) && this.isOriginAllowed(reqOrigin, origin)) {
      this.setHeader('Access-Control-Allow-Origin', reqOrigin)
    }

    return this
  }

  /**
   * Configure the `Access-Control-Allow-Methods` header based on the CORS options.
   *
   * @param {methods} HttpCorsConfig - The CORS options.
   * @returns The middleware instance for method chaining.
   */
  private configureMethods ({ methods }: Partial<HttpCorsConfig>): this {
    let allowMethods: string
    if (Array.isArray(methods)) {
      allowMethods = isNotEmpty(methods) ? methods.join(',') : '*'
    } else {
      allowMethods = methods ?? '*'
    }

    return this.setHeader('Access-Control-Allow-Methods', allowMethods)
  }

  /**
   * Configure the `Access-Control-Allow-Credentials` header if allowed.
   *
   * @param {credentials} HttpCorsConfig - The CORS options.
   * @returns The middleware instance for method chaining.
   */
  private configureCredentials ({ credentials }: Partial<HttpCorsConfig>): this {
    return credentials === true ? this.setHeader('Access-Control-Allow-Credentials', 'true') : this
  }

  /**
   * Configure the `Access-Control-Allow-Headers` header based on the event headers and CORS options.
   *
   * @param {allowedHeaders} HttpCorsConfig - The CORS options.
   * @param event - The incoming event.
   * @returns The middleware instance for method chaining.
   */
  private configureAllowedHeaders ({ allowedHeaders }: Partial<HttpCorsConfig>, event: IncomingHttpEvent): this {
    // A list, or a string of comma-separated names, answers the same. Nothing configured echoes what
    // the browser asked for, and the answer then depends on that request header.
    let allowed = this.toList(allowedHeaders)

    if (allowed === '') {
      this.addVary('Access-Control-Request-Headers')
      allowed = event.getHeader<string>('access-control-request-headers', '')
    }

    if (isNotEmpty<string>(allowed)) {
      this.setHeader('Access-Control-Allow-Headers', allowed)
    }

    return this
  }

  /**
   * Configure the `Access-Control-Expose-Headers` header based on the CORS options.
   *
   * @param {exposedHeaders} HttpCorsConfig - The CORS options.
   * @returns The middleware instance for method chaining.
   */
  private configureExposedHeaders ({ exposedHeaders }: Partial<HttpCorsConfig>): this {
    if (Array.isArray(exposedHeaders)) {
      exposedHeaders = exposedHeaders.join(',')
    }

    if (isNotEmpty<string>(exposedHeaders)) {
      this.setHeader('Access-Control-Expose-Headers', exposedHeaders)
    }

    return this
  }

  /**
   * Configure the `Access-Control-Max-Age` header if provided in the CORS options.
   *
   * @param {maxAge} HttpCorsConfig - The CORS options.
   * @returns The middleware instance for method chaining.
   */
  private configureMaxAge ({ maxAge }: Partial<HttpCorsConfig>): this {
    // `null` and `undefined` mean there is no max age: the header is left out, not sent as the word.
    return maxAge === undefined || maxAge === null ? this : this.setHeader('Access-Control-Max-Age', String(maxAge))
  }

  /**
   * Set a response header.
   *
   * @param name - The name of the header to set.
   * @param value - The value of the header to set.
   * @returns The middleware instance for method chaining.
   */
  private setHeader (name: string, value: string): this {
    this.headers.set(name, value)
    return this
  }

  /**
   * Add a header to the `Vary` list for the response.
   *
   * @param value - The header name to add to `Vary`.
   * @returns The middleware instance for method chaining.
   */
  private addVary (value: string): this {
    this.headerVary.push(value)
    return this
  }

  /**
   * Turn a list option into the value of a header: a list or a string of comma-separated names, with
   * the stray spaces and empty names removed.
   *
   * @param value - The option, as the application wrote it.
   * @returns The names joined by commas, or an empty string when there is none.
   */
  private toList (value: string | string[] | undefined): string {
    return (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((name) => String(name).trim())
      .filter((name) => name !== '')
      .join(',')
  }
}

/**
 * Meta Middleware for processing CORS headers.
 */
export const MetaHandleCorsMiddleware: MetaMiddleware<IncomingHttpEvent, OutgoingHttpResponse> = { module: HandleCorsMiddleware, isClass: true, global: true }

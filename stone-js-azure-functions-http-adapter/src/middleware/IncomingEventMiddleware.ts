import { IP_HEADERS, AZURE_FUNCTIONS_HTTP_PLATFORM } from '../constants'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { BodyLimitError, CookieCollection, getCharset, NormalizedWebRequest, normalizeWebRequest, parseRequestBody, resolveBodyLimit } from '@stone-js/http-core'
import { AzureFunctionsHttpAdapterError } from '../errors/AzureFunctionsHttpAdapterError'
import { AzureFunctionsHttpAdapterContext, AzureFunctionsHttpAdapterResponseBuilder } from '../declarations'

/**
 * Transforms a Web `Request` into a Stone.js `IncomingHttpEvent`.
 *
 * It relies only on Web-standard APIs (`URL`, `Headers`, `arrayBuffer()`), which is exactly what the
 * Azure Functions v4 `HttpRequest` exposes — no `node:http`, no `proxy-addr`. The untouched request
 * body is exposed as `metadata.rawBody`; the body is read into `body` by the rule every HTTP adapter
 * shares (`parseRequestBody`).
 */
export class IncomingEventMiddleware {
  private readonly logger: ILogger
  private readonly blueprint: IBlueprint

  /**
   * @param options - The auto-wired blueprint and logger.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
  }

  /**
   * Build the incoming event from the request.
   *
   * @param context - The adapter context.
   * @param next - The next middleware.
   * @returns The raw-response builder.
   * @throws {AzureFunctionsHttpAdapterError} When the context is missing required components.
   */
  async handle (context: AzureFunctionsHttpAdapterContext, next: NextMiddleware<AzureFunctionsHttpAdapterContext, AzureFunctionsHttpAdapterResponseBuilder>): Promise<AzureFunctionsHttpAdapterResponseBuilder> {
    if (context.rawEvent === undefined || context.incomingEventBuilder?.add === undefined) {
      throw new AzureFunctionsHttpAdapterError('The context is missing required components.')
    }

    const request = context.rawEvent
    const normalized = await this.normalize(request)

    context
      .incomingEventBuilder
      .add('url', normalized.url)
      .add('ip', normalized.ip)
      .add('ips', normalized.ip.length > 0 ? [normalized.ip] : [])
      .addIf('method', normalized.method)
      .add('headers', normalized.headers)
      .add('queryString', normalized.rawQueryString)
      .add('protocol', normalized.url.protocol.replace(':', ''))
      .add('cookies', CookieCollection.create(normalized.cookies.join('; '), this.getCookieOptions(), this.getCookieSecret()))
      .add('body', this.parseBody(normalized))
      .add('metadata', { rawBody: normalized.rawBody })
      .add('source', { rawEvent: request, platform: AZURE_FUNCTIONS_HTTP_PLATFORM, rawContext: context.executionContext })

    return await next(context)
  }

  /**
   * Normalize the request, refusing a body beyond `stone.http.body.limit` (default `100kb`) with 413.
   * The line that says how to raise the limit goes to the log, never to the client.
   *
   * @param request - The Web request.
   * @returns The normalized request.
   * @throws {BodyLimitError} When the body is larger than the limit.
   * @throws {SetupError} When `stone.http.body.limit` is not a size.
   */
  private async normalize (request: Parameters<typeof normalizeWebRequest>[0]): Promise<NormalizedWebRequest> {
    const limit = resolveBodyLimit(this.blueprint.get<{ limit?: unknown }>('stone.http.body', {}))

    try {
      return await normalizeWebRequest(request, IP_HEADERS, limit)
    } catch (error) {
      if (error instanceof BodyLimitError) { this.logger.info(error.notice) }
      throw error
    }
  }

  /**
   * Read the body by the rule every HTTP adapter shares (`parseRequestBody` of `@stone-js/http-core`):
   * JSON (an object or an array), a form (a flat object), text, bytes. The untouched payload stays on
   * `metadata.rawBody` whatever the type.
   *
   * @param normalized - The normalized request.
   * @returns The body.
   * @throws {BadRequestError} `400` when a JSON body is invalid, a scalar, or carries a key that poisons a prototype.
   * @throws {HttpError} `415` when the charset of the body is not one that can be decoded.
   */
  private parseBody (normalized: NormalizedWebRequest): unknown {
    const contentType = normalized.headers['content-type']
    const { defaultCharset } = this.blueprint.get<{ defaultCharset?: string }>('stone.http.body', {})

    return parseRequestBody(contentType, normalized.rawBody, getCharset(contentType ?? '', defaultCharset ?? 'utf-8'))
  }

  /**
   * @returns The configured cookie options.
   */
  private getCookieOptions (): Record<string, unknown> {
    return this.blueprint.get<Record<string, unknown>>('stone.http.cookie.options', {})
  }

  /**
   * @returns The configured cookie secret.
   */
  private getCookieSecret (): string {
    return this.blueprint.get<string>('stone.http.cookie.secret', this.blueprint.get<string>('stone.secret', ''))
  }
}

/**
 * Meta middleware for processing incoming AzureFunctionsHttp events.
 */
export const MetaIncomingEventMiddleware: MetaMiddleware<any, any> = { module: IncomingEventMiddleware, isClass: true }

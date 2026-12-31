import { HttpError } from '../errors/HttpError'
import { IncomingHttpEvent } from '../IncomingHttpEvent'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'
import { limitRefusalNotice } from '../limits'
import { HTTP_REQUEST_HEADER_FIELDS_TOO_LARGE } from '../constants'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/**
 * Kernel middleware that rejects requests carrying too many headers or cookies.
 *
 * Defence-in-depth against denial-of-service. The Node HTTP server already bounds header
 * count/size, but that protection is unavailable on serverless runtimes (AWS Lambda, edge),
 * so this adapter-agnostic guard enforces the limits uniformly wherever an `IncomingHttpEvent`
 * is processed. Limits come from `stone.http.limits` (`0` disables a given check).
 *
 * It is registered by default, on `stone.kernel.middleware`, by the HTTP blueprint every HTTP adapter
 * starts from: configuring `stone.http.limits` is all an application does to have it enforced. An
 * event that is not an HTTP one (a console command, a message) has no headers to count and goes through.
 *
 * The limits are defaults, so a refusal says so: next to the `431` it writes one `info` line that names the
 * key of the limit that was crossed, how to raise it and where the documentation is (see `limitRefusalNotice`).
 * The default log level of an application shows errors only: `stone.logger.level` at `info` shows the line.
 *
 * @template TEvent - The incoming HTTP event type.
 * @template UResponse - The outgoing HTTP response type.
 */
export class RequestLimitsMiddleware {
  private readonly logger: ILogger
  private readonly blueprint: IBlueprint

  /**
   * Create a RequestLimitsMiddleware.
   *
   * @param options - The configuration blueprint and the logger the refusals are written to.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
  }

  /**
   * Reject over-sized requests, otherwise continue the pipeline.
   *
   * @param event - The incoming HTTP event.
   * @param next - The next middleware.
   * @returns The outgoing HTTP response.
   * @throws {HttpError} 431 when the header or cookie count exceeds the configured limit.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    // The kernel middleware is global: with an HTTP adapter and a console one in the same
    // application, this one also sees events that carry neither headers nor cookies.
    if (event.headers === undefined || event.cookies === undefined) { return await next(event) }

    const maxHeaders = this.blueprint.get<number>('stone.http.limits.maxHeaders', 0)
    const maxCookies = this.blueprint.get<number>('stone.http.limits.maxCookies', 0)

    if (maxHeaders > 0) {
      const headerCount = Object.keys(event.headers).length
      if (headerCount > maxHeaders) {
        this.explain({ what: 'headers', key: 'stone.http.limits.maxHeaders', seen: headerCount, limit: maxHeaders })
        throw new HttpError(`Too many request headers (${headerCount} > ${maxHeaders}).`, HTTP_REQUEST_HEADER_FIELDS_TOO_LARGE)
      }
    }

    if (maxCookies > 0) {
      const cookieCount = Object.keys(event.cookies.all()).length
      if (cookieCount > maxCookies) {
        this.explain({ what: 'cookies', key: 'stone.http.limits.maxCookies', seen: cookieCount, limit: maxCookies })
        throw new HttpError(`Too many cookies (${cookieCount} > ${maxCookies}).`, HTTP_REQUEST_HEADER_FIELDS_TOO_LARGE)
      }
    }

    return await next(event)
  }

  /**
   * Tell the application, in the log and not to the client, which default limit just refused a request.
   *
   * Only the counts and the key are written: never a header name, a cookie or a value of the request.
   *
   * @param refusal - What was counted (`headers` or `cookies`), the configuration key of the limit, how many
   * the request carried and what the limit allows.
   */
  private explain ({ what, key, seen, limit }: { what: string, key: string, seen: number, limit: number }): void {
    this.logger.info(limitRefusalNotice({
      key,
      limit,
      canDisable: true,
      what: `it carries ${seen} ${what}`,
      status: HTTP_REQUEST_HEADER_FIELDS_TOO_LARGE
    }))
  }
}

/**
 * Meta middleware for the request limits.
 *
 * First in the chain (the pipeline runs the lowest priority number first, and a middleware that does
 * not say runs at 10): a request that goes beyond a limit is refused before any other middleware of
 * the application has spent anything on it.
 */
export const MetaRequestLimitsMiddleware: MetaMiddleware<any, any> = {
  module: RequestLimitsMiddleware,
  isClass: true,
  priority: 0
}

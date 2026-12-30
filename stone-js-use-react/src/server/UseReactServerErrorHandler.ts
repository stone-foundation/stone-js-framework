import {
  Logger,
  ILogger,
  IBlueprint,
  AdapterErrorContext,
  IAdapterErrorHandler,
  AdapterEventBuilderType
} from '@stone-js/core'
import { renderToString } from 'react-dom/server'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { htmlTemplate } from '../UseReactPageInternals'
import { buildAdapterErrorComponent } from '@stone-js/use-react-core'
import { jsonErrorMessage, wantsJson } from './negotiation'

/** The statuses an error response can carry. Anything else an error claims is not an error status. */
const MIN_ERROR_STATUS = 400
const MAX_ERROR_STATUS = 599
const INTERNAL_SERVER_ERROR = 500

/**
 * The status an adapter error asks for.
 *
 * Read from where the adapters' own handlers read it: the cause (`status`, which is where the Node
 * adapter looks, and the one `co-body` and `raw-body` set on a body that is too large or not JSON;
 * `statusCode`, which is where the Lambda and Fetch adapters also look) and the error itself
 * (`statusCode`, which is what http-core errors and most library errors carry). A bad request must
 * stay a 400 whether it is answered here or by the Node adapter's own handler.
 *
 * Only an error status is believed: `res.statusCode = 200` on a failure would answer success, and a
 * number outside 100-999 makes Node throw, from inside the handler that exists to not throw.
 *
 * @param error - The error being answered.
 * @returns The status to answer with.
 */
function statusOf (error: any): number {
  const claimed = [error?.cause?.status, error?.cause?.statusCode, error?.statusCode]

  return claimed.find((status): status is number => {
    return Number.isInteger(status) && status >= MIN_ERROR_STATUS && status <= MAX_ERROR_STATUS
  }) ?? INTERNAL_SERVER_ERROR
}

/**
 * The raw request, as an HTTP request that content negotiation can read.
 *
 * An error raised at the adapter has no incoming event: the adapter's own middleware had not built
 * it yet, which is often the reason for the error. What it has is the platform's raw request, and
 * every server platform keeps its headers in a `headers` object (a `Headers` for a Fetch `Request`).
 * They are turned into the same event the kernel would have built, so that the answer is negotiated
 * by the very code that negotiates every other answer, not by a second reading of the header.
 *
 * Negotiation never fails an error response: when the headers cannot be read, nothing can be asked
 * of them and the answer is the page, as it always was.
 *
 * @param rawEvent - The platform's raw request.
 * @returns The request, or nothing when it has no readable headers.
 */
function requestOf (rawEvent: unknown): IncomingHttpEvent | undefined {
  const headers = (rawEvent as { headers?: unknown } | undefined)?.headers

  if (typeof headers !== 'object' || headers === null) { return undefined }

  try {
    return IncomingHttpEvent.create({
      ip: '',
      url: new URL('http://localhost/'),
      // Required by the event, read by no one: this event exists to be negotiated with.
      source: { rawEvent, rawContext: undefined, platform: 'use-react' },
      headers: headers instanceof Headers ? headers : stringHeaders(headers as Record<string, unknown>)
    })
  } catch {
    return undefined
  }
}

/**
 * The headers of a raw request, as the strings a `Headers` takes.
 *
 * A platform may hand over a repeated header as a list, or leave a value out.
 *
 * @param headers - The platform's headers object.
 * @returns Name and value, both strings.
 */
function stringHeaders (headers: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).flatMap(([name, value]): Array<[string, string]> => {
      if (typeof value === 'string') { return [[name, value]] }
      if (Array.isArray(value)) { return [[name, value.join(', ')]] }
      return []
    })
  )
}

/**
 * UseReactServerErrorHandler options.
 */
export interface UseReactServerErrorHandlerOptions {
  logger: ILogger
  blueprint: IBlueprint
}

/**
 * Class representing an UseReactServerErrorHandler.
 *
 * Adapter level error handler for React applications.
 */
export class UseReactServerErrorHandler implements IAdapterErrorHandler<unknown, unknown, unknown> {
  private readonly logger: ILogger
  private readonly blueprint: IBlueprint

  /**
   * Create an UseReactServerErrorHandler.
   *
   * @param options - UseReactServerErrorHandler options.
   */
  constructor ({ blueprint }: UseReactServerErrorHandlerOptions) {
    this.blueprint = blueprint
    this.logger = Logger.getInstance()
  }

  /**
   * Handle an error.
   *
   * An error page is for a client that asked for a page. A client that asked for JSON gets a JSON
   * error, decided by the same rule as the kernel's own errors (`wantsJson`), with the same message
   * (a client error says what it is, a server error says "Internal Server Error" and nothing more).
   * The status is the same either way.
   *
   * What the client gets depends on its `Accept` header, so the response says so (`Vary: Accept`).
   * That is only said when the request could be negotiated with: an error answered without reading
   * the request does not depend on it.
   *
   * @param error - The error to handle.
   * @param context - The context of the adapter.
   * @returns The raw response.
   */
  public async handle (
    error: any,
    context: AdapterErrorContext<unknown, unknown, unknown>
  ): Promise<AdapterEventBuilderType<unknown>> {
    this.logger.error(error.message, { error })

    const statusCode = statusOf(error)
    const request = requestOf(context.rawEvent)
    const asJson = request !== undefined && wantsJson(request)
    const headers = new Headers({ 'Content-Type': asJson ? 'application/json; charset=utf-8' : 'text/html' })

    if (request !== undefined) { headers.set('Vary', 'Accept') }

    return context
      .rawResponseBuilder
      .add('statusCode', statusCode)
      .add('headers', headers)
      .add('body', asJson ? JSON.stringify({ error: jsonErrorMessage(error, statusCode) }) : await this.getErrorBody(error, context))
  }

  /**
   * Get the error body.
   *
   * @param error - The error to handle.
   * @returns The error body.
  */
  private async getErrorBody (error: any, context: AdapterErrorContext<unknown, unknown, unknown>): Promise<string> {
    const statusCode = statusOf(error)
    const template = htmlTemplate(this.blueprint)
    const ClientApp = await buildAdapterErrorComponent(this.blueprint, context, statusCode, error)

    return template.replace('<!--app-html-->', renderToString(ClientApp))
  }
}

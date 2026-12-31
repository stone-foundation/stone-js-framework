import statuses from 'statuses'
import { webResponseBody } from '@stone-js/http-core'
import { NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { AzureFunctionsHttpAdapterError } from '../errors/AzureFunctionsHttpAdapterError'
import { AzureFunctionsHttpAdapterContext, AzureFunctionsHttpAdapterResponseBuilder } from '../declarations'

/**
 * Maps the Stone.js `OutgoingHttpResponse` onto the Web `Response` options.
 *
 * It lifts the status, headers and body, and emits every `Set-Cookie` as a separate value (never
 * folded). `HEAD` responses carry no body. A file is sent as the stream of its file, and a stream
 * as it is produced (see `webResponseBody`).
 */
export class ServerResponseMiddleware {
  /**
   * @param context - The adapter context.
   * @param next - The next middleware.
   * @returns The raw-response builder.
   * @throws {AzureFunctionsHttpAdapterError} When the context is missing required components.
   */
  async handle (context: AzureFunctionsHttpAdapterContext, next: NextMiddleware<AzureFunctionsHttpAdapterContext, AzureFunctionsHttpAdapterResponseBuilder>): Promise<AzureFunctionsHttpAdapterResponseBuilder> {
    const rawResponseBuilder = await next(context)

    if (context.incomingEvent === undefined || context.outgoingResponse === undefined || rawResponseBuilder?.add === undefined) {
      throw new AzureFunctionsHttpAdapterError('The context is missing required components.')
    }

    const response = context.outgoingResponse
    const statusCode = response.statusCode ?? 500
    const headers = response.headers
    const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []

    const headerRecord: Record<string, string> = {}
    headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') { headerRecord[key] = value }
    })

    rawResponseBuilder
      .add('status', statusCode)
      .add('statusText', response.statusMessage ?? statuses.message[statusCode])
      .add('headers', headerRecord)
      .add('cookies', cookies)

    if (!context.incomingEvent.isMethod('HEAD')) {
      rawResponseBuilder.add('body', webResponseBody(response))
    }

    return rawResponseBuilder
  }
}

/**
 * Meta middleware for processing server responses.
 */
export const MetaServerResponseMiddleware: MetaMiddleware<any, any> = { module: ServerResponseMiddleware, isClass: true }

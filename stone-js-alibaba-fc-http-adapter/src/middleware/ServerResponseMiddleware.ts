import statuses from 'statuses'
import { readFileSync } from 'node:fs'
import { BinaryFileResponse } from '@stone-js/http-core'
import { NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { AlibabaFcHttpAdapterError } from '../errors/AlibabaFcHttpAdapterError'
import { AlibabaFcHttpAdapterContext, AlibabaFcHttpAdapterResponseBuilder } from '../declarations'

/**
 * Maps the Stone.js `OutgoingHttpResponse` onto the Web `Response` options.
 *
 * It lifts the status, headers and body, and emits every `Set-Cookie` as a separate value (never
 * folded). `HEAD` responses carry no body. A file is read and sent as bytes: FC's `send()` takes a
 * string or a `Buffer`, never a stream, so the file is held in memory for the length of the response.
 */
export class ServerResponseMiddleware {
  /**
   * @param context - The adapter context.
   * @param next - The next middleware.
   * @returns The raw-response builder.
   * @throws {AlibabaFcHttpAdapterError} When the context is missing required components.
   */
  async handle (context: AlibabaFcHttpAdapterContext, next: NextMiddleware<AlibabaFcHttpAdapterContext, AlibabaFcHttpAdapterResponseBuilder>): Promise<AlibabaFcHttpAdapterResponseBuilder> {
    const rawResponseBuilder = await next(context)

    if (context.incomingEvent === undefined || context.outgoingResponse === undefined || rawResponseBuilder?.add === undefined) {
      throw new AlibabaFcHttpAdapterError('The context is missing required components.')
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
      rawResponseBuilder.add('body', response instanceof BinaryFileResponse ? this.readFile(response) : this.normalizeBody(response.content))
    }

    return rawResponseBuilder
  }

  /**
   * Reads the file of a file response, which `response.content` does not hold.
   *
   * @param response - The prepared file response.
   * @returns The bytes of the file, or `null` when the status carries no body (a `304`).
   */
  private readFile (response: BinaryFileResponse): Buffer | null {
    return response.isEmpty() ? null : readFileSync(response.file.getPath())
  }

  /**
   * Coerces the prepared response content into a Web `BodyInit`.
   *
   * @param content - The prepared response content.
   * @returns A body suitable for `new Response(...)`.
   */
  private normalizeBody (content: unknown): BodyInit | null {
    if (content === undefined || content === null) { return null }
    if (typeof content === 'string') { return content }
    if (content instanceof Uint8Array || content instanceof ArrayBuffer) { return content as BodyInit }
    return JSON.stringify(content)
  }
}

/**
 * Meta middleware for processing server responses.
 */
export const MetaServerResponseMiddleware: MetaMiddleware<any, any> = { module: ServerResponseMiddleware, isClass: true }

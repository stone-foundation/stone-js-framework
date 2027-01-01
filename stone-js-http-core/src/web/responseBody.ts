import { Readable } from 'node:stream'
import { createReadStream } from 'node:fs'
import { isStreamContent } from '../streamContent'
import { BinaryFileResponse } from '../BinaryFileResponse'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'

/**
 * The statuses a Web `Response` cannot carry a body with.
 */
const NULL_BODY_STATUSES = new Set([204, 205, 304])

/**
 * The body of a Web `Response`, from what an application answered.
 *
 * Two adapters build a Web `Response` (`@stone-js/fetch-adapter` and
 * `@stone-js/azure-functions-http-adapter`), and each had a copy of this: a string and bytes were sent,
 * and **everything else was written as JSON**, so a file was an empty body under a correct
 * `Content-Length` and a stream was the JSON of its own fields. It lives here, once, for the same
 * reason the request is read once (see `normalizeWebRequest`).
 *
 * - A file response is sent as the stream of its file, read as it is sent, never held in memory.
 * - A stream (Node `Readable` or Web `ReadableStream`) is sent as it is produced.
 * - A response whose status carries no body (`204`, `304`) is sent with none.
 * - Text and bytes are sent as they are, and anything else as JSON, which is what the response
 *   preparation had already done to a plain object by the time it gets here.
 *
 * @param response - The prepared response.
 * @returns A body fit for `new Response(...)`, or `null` when there is none.
 */
export function webResponseBody (response: OutgoingHttpResponse): BodyInit | null {
  if (response.statusCode !== undefined && NULL_BODY_STATUSES.has(response.statusCode)) { return null }

  if (response instanceof BinaryFileResponse) {
    return Readable.toWeb(createReadStream(response.file.getPath())) as unknown as ReadableStream<Uint8Array>
  }

  const content = response.content

  if (content === undefined || content === null) { return null }
  if (typeof content === 'string') { return content }
  if (content instanceof Uint8Array || content instanceof ArrayBuffer) { return content as BodyInit }
  if (isStreamContent(content)) { return content instanceof Readable ? Readable.toWeb(content) as unknown as ReadableStream<Uint8Array> : content }

  return JSON.stringify(content)
}

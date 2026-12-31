import { Readable } from 'node:stream'

/**
 * A body that is read as it is written: a Node `Readable` or a Web `ReadableStream`.
 */
export type StreamContent = Readable | ReadableStream<Uint8Array>

/**
 * Whether a response content is a stream, to be piped to the client rather than printed.
 *
 * A handler that returns a stream wants the bytes sent as they are produced (streaming server-side
 * rendering, server-sent events, a large export). A stream is an object, and every object used to be
 * written as JSON, so what the client received was the serialized fields of the stream, not its data.
 * It is told apart here, once, so that the response leaves it alone and the adapter pipes it.
 *
 * @param content - A response content.
 * @returns True when the content is a Node `Readable` or a Web `ReadableStream`.
 */
export function isStreamContent (content: unknown): content is StreamContent {
  if (typeof content !== 'object' || content === null) { return false }

  return content instanceof Readable || typeof (content as { getReader?: unknown }).getReader === 'function'
}

import bytes from 'bytes'
import typeIs from 'type-is'
import rawBody from 'raw-body'
import bodyParser from 'co-body'
import querystring from 'node:querystring'
import { resolveMethodOverride } from '../method-override'
import { IBlueprint, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { isMultipart, getCharset } from '@stone-js/http-core'
import { GcpCloudFunctionsHttpAdapterError } from '../errors/GcpCloudFunctionsHttpAdapterError'
import { GcpHttpFunctionRequest, GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder } from '../declarations'

/**
 * Represents the configuration options for parsing the request body.
 */
interface HttpBodyOptions {
  limit: string
  defaultType: string
  defaultCharset: string
}

/**
 * Class representing a BodyEventMiddleware.
 *
 * An opt-in building block for apps that want Stone.js body parsing (limit, type detection, method
 * override) instead of relying on the Functions Framework body-parser. On GCP the request stream is
 * consumed before the handler runs, so this reads the framework-parsed `body`/`rawBody` and only
 * falls back to reading the live stream for local invocations.
 *
 * @author Mr. Stone
 */
export class BodyEventMiddleware {
  /**
   * The blueprint for resolving configuration and dependencies.
   */
  private readonly blueprint: IBlueprint

  /**
   * Create a BodyEventMiddleware.
   *
   * @param {blueprint} options - Options for creating the BodyEventMiddleware.
   */
  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.blueprint = blueprint
  }

  /**
   * Handles the incoming event, processes it, and invokes the next middleware in the pipeline.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the destination type after processing.
   *
   * @throws {GcpCloudFunctionsHttpAdapterError} If required components such as the rawEvent or IncomingEventBuilder are not provided.
   */
  async handle (context: GcpCloudFunctionsHttpAdapterContext, next: NextMiddleware<GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder>): Promise<GcpCloudFunctionsHttpAdapterResponseBuilder> {
    if (context.rawEvent === undefined || context.incomingEventBuilder?.add === undefined) {
      throw new GcpCloudFunctionsHttpAdapterError('The context is missing required components.')
    }

    if (!isMultipart(context.rawEvent)) {
      const { body, rawBody } = await this.getBody(context.rawEvent)

      context
        .incomingEventBuilder
        .add('body', body)
        // Expose the untouched payload (webhook signatures, etc.) without confusing it with the
        // parsed body — instead of dumping the whole parsed body into metadata.
        .add('metadata', { rawBody })

      // In fullstack forms, the method is spoofed; only honour a safe, gated override.
      const method = resolveMethodOverride(this.blueprint, context.rawEvent, (body as any)?.$method$)
      if (method !== undefined) { context.incomingEventBuilder.add('method', method) }
    }

    return await next(context)
  }

  /**
   * Extract and parse the body from the message.
   *
   * @param message - The incoming GCP Cloud Functions HTTP request.
   * @returns A Promise resolving to the parsed body.
   * @throws {GcpCloudFunctionsHttpAdapterError} If the body parsing fails or is invalid.
   */
  private async getBody (message: GcpHttpFunctionRequest): Promise<{ body: unknown, rawBody?: string | Buffer }> {
    // The Functions Framework already parsed JSON/urlencoded/text bodies before the handler runs.
    if (message.body !== undefined && message.body !== null) {
      const raw = message.rawBody
      return { body: message.body, rawBody: raw === undefined ? undefined : raw.toString('utf-8') }
    }

    if (!typeIs.hasBody(message)) {
      return { body: {} }
    }

    const defaultOptions = { limit: '100kb', defaultType: 'text/plain', defaultCharset: 'utf-8' }
    const { defaultType, defaultCharset, limit: rawLimit } = this.blueprint.get<HttpBodyOptions>('stone.http.body', defaultOptions)
    const limit = bytes.parse(rawLimit) ?? 100000
    const encoding = getCharset(message, defaultCharset)

    try {
      // GCP exposes the untouched payload on `rawBody`; parse it directly. The framework consumes the
      // stream (so it cannot be re-read) and `rawBody` is already decoded (so no re-inflation).
      if (Buffer.isBuffer(message.rawBody)) {
        return this.parseRawBody(message, message.rawBody, limit, encoding, defaultType)
      }

      // Fallback: the stream is still readable (local invocation without the Functions Framework).
      const length = message.headers['content-length']
      switch (typeIs(message, ['urlencoded', 'json', 'text', 'bin']) ?? defaultType) {
        case 'bin': {
          const buffer = await rawBody(message, { length, limit })
          return { body: buffer, rawBody: buffer }
        }
        case 'json': {
          const { parsed, raw } = await bodyParser.json(message, { limit, encoding, returnRawBody: true })
          return { body: parsed, rawBody: raw }
        }
        case 'text': {
          const { parsed, raw } = await bodyParser.text(message, { limit, encoding, returnRawBody: true })
          return { body: parsed, rawBody: raw }
        }
        case 'urlencoded': {
          const { parsed, raw } = await bodyParser.form(message, { limit, encoding, returnRawBody: true })
          return { body: parsed, rawBody: raw }
        }
        default:
          return { body: {} }
      }
    } catch (error: any) {
      // Surface the real parsing cause (payload too large, invalid JSON…) instead of a copy-paste. The body
      // the parser kept on the error is not part of it: it is the client's, and an error travels to loggers.
      if (typeof error === 'object' && error !== null) { delete error.body }

      // A body that is not JSON is the client's mistake: a `400`, as it is on the other adapters. Left as it
      // came, `JSON.parse` failed with no status at all, a `500` whose log line carried the error and its cause.
      const failure = new GcpCloudFunctionsHttpAdapterError(`Failed to parse the request body: ${describeBodyFailure(error)}`, { cause: error })

      throw error instanceof SyntaxError ? Object.assign(failure, { statusCode: 400 }) : failure
    }
  }

  /**
   * Parse the already-buffered `rawBody` (GCP path) by content type, enforcing the configured limit.
   *
   * @param message - The incoming request (for content-type detection).
   * @param buffer - The untouched request payload captured by the Functions Framework.
   * @param limit - The maximum allowed body size, in bytes.
   * @param encoding - The charset to decode text payloads with.
   * @param defaultType - The fallback content type when none matches.
   * @returns The parsed body and its raw form.
   */
  private parseRawBody (message: GcpHttpFunctionRequest, buffer: Buffer, limit: number, encoding: string, defaultType: string): { body: unknown, rawBody: string | Buffer } {
    if (buffer.length > limit) {
      // A body beyond the limit is the client's: `status` is where the body parsers write it, and where it is read.
      throw Object.assign(new Error(`request entity too large (limit ${limit} bytes)`), { status: 413 })
    }

    const type = typeIs(message, ['urlencoded', 'json', 'text', 'bin']) ?? defaultType

    if (type === 'bin') {
      return { body: buffer, rawBody: buffer }
    }

    const text = buffer.toString(encoding as BufferEncoding)

    switch (type) {
      case 'json':
        return { body: text.trim().length === 0 ? {} : JSON.parse(text), rawBody: text }
      case 'urlencoded':
        return { body: querystring.parse(text), rawBody: text }
      case 'text':
        return { body: text, rawBody: text }
      default:
        return { body: {}, rawBody: text }
    }
  }
}

/**
 * What went wrong with a body, in words that carry none of it.
 *
 * A parser says more than where it stopped: V8 quotes the text around a mistake in JSON
 * (`Unexpected token 'h', "hunter2-se"... is not valid JSON`), and `co-body` keeps the whole body on
 * the error it throws (`error.body`). A line written to the log with either of those is a line that
 * holds a password or a token a client sent, so the log gets the position of the mistake and nothing
 * the client wrote. Any other failure (a body too large) says what it says.
 *
 * @param error - What the body parser threw.
 * @returns The message of the failure, without any part of the body.
 */
function describeBodyFailure (error: any): string {
  if (!(error instanceof SyntaxError)) { return String(error?.message ?? error) }

  const position = /at position \d+(?: \(line \d+ column \d+\))?/.exec(error.message)?.[0]

  return position === undefined ? 'the body is not valid JSON' : `the body is not valid JSON ${position}`
}

/**
 * Meta Middleware for processing the request body.
 */
export const MetaBodyEventMiddleware: MetaMiddleware<any, any> = { module: BodyEventMiddleware, isClass: true }

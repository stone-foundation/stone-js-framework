import bytes from 'bytes'
import typeIs from 'type-is'
import rawBody from 'raw-body'
import bodyParser from 'co-body'
import { resolveMethodOverride } from '../method-override'
import { IBlueprint, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { isMultipart, getCharset, requestBodyKind, parseRequestBody } from '@stone-js/http-core'
import { GcpCloudFunctionsHttpAdapterError } from '../errors/GcpCloudFunctionsHttpAdapterError'
import { GcpHttpFunctionRequest, GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder } from '../declarations'

/**
 * Represents the configuration options for parsing the request body.
 */
interface HttpBodyOptions {
  limit: string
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
      const { body, rawBody } = await this.read(context.rawEvent)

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
   * Read the body of a request, by the rule every HTTP adapter shares (`@stone-js/http-core`).
   *
   * The Functions Framework drains the request stream before the handler runs and keeps the untouched
   * bytes on `rawBody`: those bytes are what is read, so a `+json` type, a form, a scalar or a body over
   * `stone.http.body.limit` are answered as they are on every other platform, whatever the framework's
   * own body parser made of them. A request the framework left no bytes for keeps the `body` it parsed
   * (an empty one, or one set by something else), and a live stream (a local invocation without the
   * framework) is read here, with the limit, the inflation and the charset.
   *
   * @param message - The incoming GCP Cloud Functions HTTP request.
   * @returns The parsed body and the untouched payload.
   * @throws {GcpCloudFunctionsHttpAdapterError} A body that cannot be read, which is the client's: `400`, `413` or `415`.
   */
  async read (message: GcpHttpFunctionRequest): Promise<{ body: unknown, rawBody?: string | Buffer }> {
    const defaultOptions = { limit: '100kb', defaultCharset: 'utf-8' }
    const { defaultCharset, limit: rawLimit } = this.blueprint.get<HttpBodyOptions>('stone.http.body', defaultOptions)
    const limit = bytes.parse(rawLimit) ?? 100000
    const encoding = getCharset(message, defaultCharset)
    const contentType = message.headers['content-type']

    try {
      if (Buffer.isBuffer(message.rawBody) && message.rawBody.length > 0) {
        if (message.rawBody.length > limit) {
          // A body beyond the limit is the client's: `status` is where the body parsers write it, and where it is read.
          throw Object.assign(new Error(`request entity too large (limit ${limit} bytes)`), { status: 413 })
        }

        return { body: parseRequestBody(contentType, message.rawBody, encoding), rawBody: message.rawBody.toString('utf-8') }
      }

      if (message.body !== undefined && message.body !== null) {
        const raw = message.rawBody
        return { body: message.body, rawBody: raw === undefined ? undefined : raw.toString('utf-8') }
      }

      if (!typeIs.hasBody(message)) { return { body: {} } }

      // The stream is still readable (a local invocation without the Functions Framework).
      const kind = requestBodyKind(contentType)

      if (kind === 'other') { return { body: {} } }

      if (kind === 'bin') {
        const buffer = await rawBody(message, { length: message.headers['content-length'], limit })
        return { body: parseRequestBody(contentType, buffer), rawBody: buffer }
      }

      const text = await bodyParser.text(message, { limit, encoding })
      return { body: parseRequestBody(contentType, text), rawBody: text }
    } catch (error: any) {
      // Surface the real parsing cause (payload too large, invalid JSON…) instead of a copy-paste. Neither the
      // message of `@stone-js/http-core` nor the one the stream parser gives holds a byte of the body, and the
      // body the parser kept on the error is not part of it: it is the client's, and an error travels to loggers.
      if (typeof error === 'object' && error !== null) { delete error.body }

      throw new GcpCloudFunctionsHttpAdapterError(`Failed to parse the request body: ${String(error?.message ?? error)}`, { cause: error })
    }
  }
}

/**
 * Meta Middleware for processing the request body.
 */
export const MetaBodyEventMiddleware: MetaMiddleware<any, any> = { module: BodyEventMiddleware, isClass: true }

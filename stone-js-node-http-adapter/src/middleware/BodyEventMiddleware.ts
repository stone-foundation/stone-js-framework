import bytes from 'bytes'
import typeIs from 'type-is'
import rawBody from 'raw-body'
import bodyParser from 'co-body'
import { IncomingMessage } from 'node:http'
import { resolveMethodOverride } from '../method-override'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { HttpError, isMultipart, getCharset, limitRefusalNotice, refusalNotice, requestBodyKind, parseRequestBody } from '@stone-js/http-core'
import { FilesEventMiddleware } from './FilesEventMiddleware'
import { NodeHttpAdapterError } from '../errors/NodeHttpAdapterError'
import { NodeHttpAdapterContext, NodeHttpAdapterResponseBuilder } from '../declarations'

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
 * This middleware handles platform-specific messages and transforms them into Stone.js IncomingEvent objects.
 *
 * @author Mr. Stone
 */
export class BodyEventMiddleware {
  /**
   * The logger the refusals by a default limit are explained to.
   */
  private readonly logger: ILogger

  /**
   * The blueprint for resolving configuration and dependencies.
   */
  private readonly blueprint: IBlueprint

  /**
   * Create a BodyEventMiddleware.
   *
   * @param options - The blueprint and the logger.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
  }

  /**
   * Handles the incoming event, processes it, and invokes the next middleware in the pipeline.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the destination type after processing.
   *
   * @throws {NodeHttpAdapterError} If required components such as the rawEvent or IncomingEventBuilder are not provided.
   */
  async handle (context: NodeHttpAdapterContext, next: NextMiddleware<NodeHttpAdapterContext, NodeHttpAdapterResponseBuilder>): Promise<NodeHttpAdapterResponseBuilder> {
    if (context.rawEvent === undefined || context.incomingEventBuilder?.add === undefined) {
      throw new NodeHttpAdapterError('The context is missing required components.')
    }

    if (isMultipart(context.rawEvent)) {
      this.assertMultipartIsParsed(context.rawEvent)
    } else {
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
   * Refuse a multipart request that nothing is going to parse.
   *
   * Multipart parsing is opt-in, through `MetaFilesEventMiddleware`: a parsed file is written to disk
   * and stays there until the application moves or deletes it, which is a decision for the application,
   * not a default. This middleware leaves such a request alone, since it is not the one that parses it,
   * and when nothing else did either the handler received no body and no file, and the client was
   * answered `200`: an upload lost without a word. It is refused with `415` instead, and the error
   * says how to turn the parser on. The application is told the same thing in the log, at the `info` level,
   * with the address of the documentation.
   *
   * A request that something upstream has already read (an Express-style parser in `serverMiddleware`)
   * is not this case: the application handles uploads, only not here.
   *
   * @param message - The incoming HTTP message.
   * @throws {HttpError} `415` when the request is multipart and no parser is going to read it.
   */
  private assertMultipartIsParsed (message: IncomingMessage): void {
    if (message.readableDidRead || this.hasFilesParser()) { return }

    this.logger.info(refusalNotice({
      status: 415,
      reason: 'it is a multipart/form-data request and no middleware parses uploads',
      advice: 'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/node-http-adapter) to the adapter ' +
        'middleware, and bound them with stone.http.files.upload.limits.'
    }))

    throw Object.assign(
      new HttpError(
        'This server does not accept multipart/form-data: no middleware parses it, and the upload would be lost. ' +
        'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/node-http-adapter) to the adapter middleware, ' +
        'for example @NodeHttp({ middleware: [MetaFilesEventMiddleware] }), and bound them with stone.http.files.upload.limits.',
        415
      ),
      { expose: true }
    )
  }

  /**
   * Whether a middleware that parses multipart requests is part of the adapter's chain.
   *
   * @returns True when `FilesEventMiddleware`, or a class that extends it, is registered.
   */
  private hasFilesParser (): boolean {
    return this
      .blueprint
      .get<Array<MetaMiddleware<any, any>>>('stone.adapter.middleware', [])
      .some(({ module }) => typeof module === 'function' && (module === FilesEventMiddleware || module.prototype instanceof FilesEventMiddleware))
  }

  /**
   * Extract and parse the body from the message.
   *
   * @param message - The incoming HTTP message.
   * @returns A Promise resolving to the parsed body.
   * @throws {NodeHttpAdapterError} If the body parsing fails or is invalid.
   */
  private async getBody (message: IncomingMessage): Promise<{ body: unknown, rawBody?: string | Buffer }> {
    if (!typeIs.hasBody(message)) {
      return { body: {} }
    }

    const defaultOptions = { limit: '100kb', defaultCharset: 'utf-8' }
    const { defaultCharset, limit: rawLimit } = this.blueprint.get<HttpBodyOptions>('stone.http.body', defaultOptions)
    const limit = bytes.parse(rawLimit) ?? 100000
    const length = message.headers['content-length']
    const encoding = getCharset(message, defaultCharset)
    const contentType = message.headers['content-type']
    const kind = requestBodyKind(contentType)

    try {
      // A type nobody reads is left on the stream: the handler gets `{}`.
      if (kind === 'other') { return { body: {} } }

      // What is read here is the stream: the limit, the inflation and the charset are its business.
      // What the bytes mean is the same rule on every platform, written once in `@stone-js/http-core`.
      if (kind === 'bin') {
        const buffer = await rawBody(message, { length, limit })
        return { body: parseRequestBody(contentType, buffer), rawBody: buffer }
      }

      const text = await bodyParser.text(message, { limit, encoding })
      return { body: parseRequestBody(contentType, text), rawBody: text }
    } catch (error: any) {
      this.explainBodyTooLarge(error, limit)
      // Surface the real parsing cause (payload too large, invalid JSON…) instead of a copy-paste. Neither the
      // message of `@stone-js/http-core` nor the one the stream parser gives holds a byte of the body, and the
      // body the parser kept on the error is not part of it: it is the client's, and an error travels to loggers.
      if (typeof error === 'object' && error !== null) { delete error.body }
      throw new NodeHttpAdapterError(`Failed to parse the request body: ${String(error?.message ?? error)}`, { cause: error })
    }
  }

  /**
   * Tell the application, in the log, that its body limit refused a request.
   *
   * The body parsers say `entity.too.large` for a body beyond `stone.http.body.limit`, which is `100kb`
   * unless the application changed it. Any other parsing failure (invalid JSON) is the client's, not a limit.
   *
   * @param error - What the body parser threw.
   * @param limit - The body limit, in bytes.
   */
  private explainBodyTooLarge (error: any, limit: number): void {
    if (error?.type !== 'entity.too.large') { return }

    this.logger.info(limitRefusalNotice({
      limit,
      status: 413,
      unit: 'bytes',
      key: 'stone.http.body.limit',
      what: 'the body is too large'
    }))
  }
}

/**
 * Meta Middleware for processing the request body.
 */
export const MetaBodyEventMiddleware: MetaMiddleware<any, any> = { module: BodyEventMiddleware, isClass: true }

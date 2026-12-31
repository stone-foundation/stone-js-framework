import bytes from 'bytes'
import typeIs from 'type-is'
import { IncomingMessage } from 'node:http'
import { getRawBody, normalizeHeaders, normalizeHttpEvent } from '../event-normalizer'
import { isMultipart, getCharset, limitRefusalNotice, refusalNotice, resolveHttpMethodOverride } from '@stone-js/http-core'
import { IBlueprint, ILogger, isNotEmpty, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { AwsLambdaHttpAdapterError } from '../errors/AwsLambdaHttpAdapterError'
import { FilesEventMiddleware } from './FilesEventMiddleware'
import { AwsLambdaHttpAdapterContext, AwsLambdaHttpAdapterResponseBuilder, AwsLambdaHttpEvent } from '../declarations'

/**
 * The status of a request whose body cannot be parsed, and of one whose body is larger than the
 * configured limit: both are the client's doing, as the Node HTTP adapter already answers.
 */
const HTTP_BAD_REQUEST = 400
const HTTP_PAYLOAD_TOO_LARGE = 413
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415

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
   * @throws {AwsLambdaHttpAdapterError} If required components such as the rawEvent or IncomingEventBuilder are not provided.
   */
  async handle (context: AwsLambdaHttpAdapterContext, next: NextMiddleware<AwsLambdaHttpAdapterContext, AwsLambdaHttpAdapterResponseBuilder>): Promise<AwsLambdaHttpAdapterResponseBuilder> {
    if (context.rawEvent === undefined || context.incomingEventBuilder?.add === undefined) {
      throw new AwsLambdaHttpAdapterError('The context is missing required components.')
    }

    if (isMultipart(this.toNodeMessage(context.rawEvent))) {
      this.assertMultipartIsParsed()
    } else {
      const body = this.getBody(this.toNodeMessage(context.rawEvent), context.rawEvent)
      const method = this.resolveMethod(context.rawEvent, this.extractSpoofedMethod(body))

      context
        .incomingEventBuilder
        .add('body', body)
        // Keep the untouched payload available even after parsing (webhook signatures, etc.).
        .add('metadata', { rawBody: getRawBody(context.rawEvent) })
        // In fullstack forms, the method is spoofed and sent as a hidden field: only a safe, gated override.
      isNotEmpty(method) && context.incomingEventBuilder.add('method', method)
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
   * says how to turn the parser on. The application is told the same thing in the log, at the `info`
   * level, with the address of the documentation.
   *
   * @throws {AwsLambdaHttpAdapterError} `415` when the request is multipart and no parser is going to read it.
   */
  private assertMultipartIsParsed (): void {
    if (this.hasFilesParser()) { return }

    this.logger.info(refusalNotice({
      status: HTTP_UNSUPPORTED_MEDIA_TYPE,
      reason: 'it is a multipart/form-data request and no middleware parses uploads',
      advice: 'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/aws-lambda-http-adapter) to the adapter ' +
        'middleware, and bound them with stone.http.files.upload.limits.'
    }))

    throw Object.assign(
      new AwsLambdaHttpAdapterError(
        'This function does not accept multipart/form-data: no middleware parses it, and the upload would be lost. ' +
        'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/aws-lambda-http-adapter) to the adapter middleware, ' +
        'for example @AwsLambdaHttp({ middleware: [MetaFilesEventMiddleware] }), and bound them with stone.http.files.upload.limits.',
        { statusCode: HTTP_UNSUPPORTED_MEDIA_TYPE }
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
   * The method a form asks for, when it may have it.
   *
   * It is decided by the one rule of the Node HTTP adapter (`resolveHttpMethodOverride`): only a `POST`
   * is overridden, only to `PUT`, `PATCH` or `DELETE`, and only when the application did not turn it
   * off with `stone.http.allowMethodOverride`. The `X-HTTP-Method-Override` header wins over the field.
   * Taken as it came, a `GET` could turn itself into a `DELETE`.
   *
   * @param rawEvent - The raw event from the platform.
   * @param bodyOverride - The `$method$` of the parsed body, if it has one.
   * @returns The method to use, or undefined to keep the one the request was sent with.
   */
  private resolveMethod (rawEvent: AwsLambdaHttpEvent, bodyOverride: unknown): string | undefined {
    const { method, headers } = normalizeHttpEvent(rawEvent)

    return resolveHttpMethodOverride({
      method,
      headers,
      bodyOverride,
      allowed: this.blueprint.get<boolean>('stone.http.allowMethodOverride', true)
    })
  }

  /**
   * Extract a spoofed HTTP method from a parsed body, supporting both JSON objects and
   * urlencoded bodies (whose fields live on a `URLSearchParams`, not as own properties).
   *
   * @param body - The parsed body.
   * @returns The spoofed method, or undefined.
   */
  private extractSpoofedMethod (body: unknown): string | undefined {
    if (body instanceof URLSearchParams) { return body.get('$method$') ?? undefined }
    if (typeof body === 'object' && body !== null) { return (body as Record<string, any>).$method$ }
    return undefined
  }

  /**
   * Convert the raw event into a Node.js IncomingMessage.
   *
   * @param rawEvent - The raw event from the platform.
   * @returns The converted IncomingMessage.
   */
  private toNodeMessage (rawEvent: AwsLambdaHttpEvent): IncomingMessage {
    const headers = normalizeHeaders(rawEvent)
    return {
      headers: {
        'content-type': headers['content-type'],
        'content-length': headers['content-length'],
        'transfer-encoding': headers['transfer-encoding']
      }
    } as unknown as IncomingMessage
  }

  /**
   * Extract and parse the body from the message.
   *
   * @param message - The incoming HTTP message.
   * @returns A Promise resolving to the parsed body.
   * @throws {AwsLambdaHttpAdapterError} If the body is larger than the limit (413) or cannot be parsed (400).
   */
  private getBody (message: IncomingMessage, rawEvent: AwsLambdaHttpEvent): unknown {
    if (!typeIs.hasBody(message)) {
      // `hasBody` needs `content-length` or `transfer-encoding`. API Gateway sends one in practice,
      // but a synthetic event or a hand-rolled invoker may not, and the payload would then vanish
      // without a trace. Say so instead of returning an empty body in silence.
      if (isNotEmpty(rawEvent.body)) {
        this.logger.debug(
          'A request body was present but ignored: the event carries neither `content-length` nor ' +
          '`transfer-encoding`, so it cannot be read. Set `content-length` on the event.'
        )
      }
      return {}
    }

    const defaultOptions = { limit: '100kb', defaultType: 'text/plain', defaultCharset: 'utf-8' }
    const { defaultType, defaultCharset, limit: rawLimit } = this.blueprint.get<HttpBodyOptions>('stone.http.body', defaultOptions)
    const limit = bytes.parse(rawLimit) ?? 100000
    const encoding = getCharset(message, defaultCharset) as BufferEncoding
    const type = typeIs(message, ['urlencoded', 'json', 'text', 'bin']) ?? defaultType

    // Decode ONCE to a Buffer. Binary payloads must never round-trip through a lossy UTF-8 string
    // (which corrupts any non-UTF-8 byte); the limit is measured on the true byte length.
    const rawBuffer = this.getRawBuffer(rawEvent, encoding)

    if (rawBuffer.byteLength > limit) {
      this.logger.info(limitRefusalNotice({
        limit,
        status: HTTP_PAYLOAD_TOO_LARGE,
        unit: 'bytes',
        key: 'stone.http.body.limit',
        what: 'the body is too large'
      }))

      throw new AwsLambdaHttpAdapterError('Body payload exceeds configured limit.', { statusCode: HTTP_PAYLOAD_TOO_LARGE })
    }

    return this.parseBodyContent(type, rawBuffer, encoding)
  }

  /**
   * Decode the request body into a Buffer, honouring base64 encoding.
   *
   * @param rawEvent - The raw event containing the body.
   * @param encoding - The charset for a plain-text (non-base64) body.
   * @returns The body as a Buffer.
   */
  private getRawBuffer (rawEvent: AwsLambdaHttpEvent, encoding: BufferEncoding): Buffer {
    if (typeof rawEvent.body === 'string') {
      return rawEvent.isBase64Encoded === true
        ? Buffer.from(rawEvent.body, 'base64')
        : Buffer.from(rawEvent.body, encoding)
    }

    if (typeof rawEvent.body === 'object' && rawEvent.body !== null) {
      return Buffer.from(JSON.stringify(rawEvent.body), encoding)
    }

    return Buffer.alloc(0)
  }

  /**
   * Parse the body content based on the specified type and encoding.
   *
   * @param type - The content type of the body.
   * @param buffer - The raw body content as a Buffer.
   * @param encoding - The encoding of the body content.
   * @returns The parsed body content as an object, string, or Buffer.
   * @throws {AwsLambdaHttpAdapterError} If parsing fails: the client sent a body that cannot be read, so it is a 400.
   */
  private parseBodyContent (type: string | false, buffer: Buffer, encoding: BufferEncoding): unknown {
    try {
      switch (type) {
        case 'json': {
          const text = buffer.toString(encoding)
          return isNotEmpty(text) ? JSON.parse(text) : {}
        }
        case 'text':
          return buffer.toString(encoding)
        case 'urlencoded':
          return new URLSearchParams(buffer.toString(encoding))
        case 'bin':
          return buffer // Return the raw bytes untouched — no lossy re-encoding.
        default:
          return {}
      }
    } catch (error: any) {
      throw new AwsLambdaHttpAdapterError('Failed to parse request body.', { cause: error, statusCode: HTTP_BAD_REQUEST })
    }
  }
}

/**
 * Meta Middleware for processing the request body.
 */
export const MetaBodyEventMiddleware: MetaMiddleware<any, any> = { module: BodyEventMiddleware, isClass: true }

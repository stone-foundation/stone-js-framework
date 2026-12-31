import {
  ILogger,
  IBlueprint,
  LoggerResolver,
  AdapterErrorContext,
  IAdapterErrorHandler,
  defaultLoggerResolver,
  AdapterEventBuilderType
} from '@stone-js/core'
import mime from 'mime'
import accepts from 'accepts'
import statuses from 'statuses'
import { NodeHttpServer } from './declarations'
import { IncomingMessage, ServerResponse } from 'node:http'
import { errorStatusCode } from '@stone-js/http-core'

/**
 * NodeHttpErrorHandler options.
 */
export interface NodeHttpErrorHandlerOptions {
  blueprint: IBlueprint
}

/**
 * Class representing an NodeHttpErrorHandler.
 */
export class NodeHttpErrorHandler implements IAdapterErrorHandler<IncomingMessage, ServerResponse, NodeHttpServer> {
  private readonly logger: ILogger

  /**
   * Create an NodeHttpErrorHandler.
   *
   * @param options - NodeHttpErrorHandler options.
   */
  constructor ({ blueprint }: NodeHttpErrorHandlerOptions) {
    this.logger = blueprint.get<LoggerResolver>('stone.logger.resolver', defaultLoggerResolver)(blueprint)
  }

  /**
   * Handle an error.
   *
   * The status is the one the error stands for: the `statusCode` it declares (the way the errors of
   * `@stone-js/http-core` do), else the `status` of the error that caused it (a body parser says `413`
   * for a payload too large), else `500`. An untrusted host, a tampered cookie and an oversized upload
   * are things the client did, and all answered `500` while this read only the second of those.
   *
   * The message stays in the log, where it belongs, unless the error marks it `expose = true` (the
   * convention of `http-errors`): it is then written as the body. A refusal that tells the developer how to fix it,
   * such as a multipart request nobody is parsing, is of no use if only the server can read it.
   *
   * @param error - The error to handle.
   * @param context - The context of the adapter.
   * @returns The raw response builder.
   */
  public handle (
    error: Error,
    context: AdapterErrorContext<IncomingMessage, ServerResponse, NodeHttpServer>
  ): AdapterEventBuilderType<ServerResponse> {
    const statusCode = errorStatusCode(error)

    // A 4xx is what the client sent, not a fault of the server: one line at the `info` level, with the
    // message and nothing else. The error object is not logged with it, because its cause can carry the
    // request (an unreadable JSON body holds the raw body), and a stack says nothing about a bad request.
    if (statusCode >= 500) {
      this.logger.error(error.message, { error })
    } else {
      this.logger.info(error.message)
    }
    const type = accepts(context.rawEvent).type(['json', 'html']) as string | false
    const contentType = mime.getType(type !== false ? type : 'txt') ?? context.rawEvent.headers['content-type'] ?? 'text/plain'
    const headers = new Headers({ 'Content-Type': contentType })

    const builder = context
      .rawResponseBuilder
      .add('headers', headers)
      .add('statusCode', statusCode)
      .add('statusMessage', statuses.message[statusCode])

    if ((error as { expose?: unknown }).expose !== true) { return builder }

    // Never as HTML: a message that is exposed on purpose is still text, not markup.
    const asJson = type === 'json'
    headers.set('Content-Type', asJson ? 'application/json' : 'text/plain')

    return builder.add('body', asJson ? JSON.stringify({ error: error.message }) : error.message)
  }
}

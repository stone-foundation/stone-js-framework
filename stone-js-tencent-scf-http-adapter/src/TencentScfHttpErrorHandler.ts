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
import { errorStatusCode } from '@stone-js/http-core'
import { TencentScfContext, TencentScfHttpEvent, RawHttpResponse } from './declarations'

/**
 * TencentScfHttpErrorHandler options.
 */
export interface TencentScfHttpErrorHandlerOptions {
  blueprint: IBlueprint
}

/**
 * Class representing an TencentScfHttpErrorHandler.
 */
export class TencentScfHttpErrorHandler implements IAdapterErrorHandler<TencentScfHttpEvent, RawHttpResponse, TencentScfContext> {
  private readonly logger: ILogger

  /**
   * Create an NodeHttpErrorHandler.
   *
   * @param options - NodeHttpErrorHandler options.
   */
  constructor ({ blueprint }: TencentScfHttpErrorHandlerOptions) {
    this.logger = blueprint.get<LoggerResolver>('stone.logger.resolver', defaultLoggerResolver)(blueprint)
  }

  /**
   * Handle an error.
   *
   * @param error - The error to handle.
   * @param context - The context of the adapter.
   * @returns The raw response builder.
   */
  public handle (
    error: Error,
    context: AdapterErrorContext<TencentScfHttpEvent, RawHttpResponse, TencentScfContext>
  ): AdapterEventBuilderType<RawHttpResponse> {
    const statusCode = errorStatusCode(error)

    // A 4xx is what the client sent, not a fault of the server: one line at the `info` level, with the
    // message and nothing else. The error object is not logged with it, because its cause can carry the
    // request (an unreadable JSON body holds the raw body), and a stack says nothing about a bad request.
    if (statusCode >= 500) {
      this.logger.error(error.message, { error })
    } else {
      this.logger.info(error.message)
    }
    const requestHeaders = context.rawEvent.headers ?? {}
    const type = accepts({ headers: requestHeaders } as any).type(['json', 'html']) as string | false
    const contentType = mime.getType(type !== false ? type : 'txt') ?? requestHeaders['content-type'] ?? 'text/plain'
    const headers = new Headers({ 'Content-Type': contentType })

    const builder = context
      .rawResponseBuilder
      .add('headers', headers)
      .add('statusCode', statusCode)
      .add('statusMessage', statuses.message[statusCode])

    // The message stays in the log, where it belongs, unless the error marks it `expose = true` (the
    // convention of `http-errors`, which the Node HTTP adapter follows): a refusal that tells the
    // developer how to fix it, such as a multipart request nobody is parsing, is of no use if only the
    // server can read it.
    if ((error as { expose?: unknown }).expose !== true) { return builder }

    // Never as HTML: a message that is exposed on purpose is still text, not markup.
    const asJson = type === 'json'
    headers.set('Content-Type', asJson ? 'application/json' : 'text/plain')

    return builder.add('body', asJson ? JSON.stringify({ error: error.message }) : error.message)
  }
}

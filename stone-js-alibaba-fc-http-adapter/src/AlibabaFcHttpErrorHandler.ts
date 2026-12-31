import statuses from 'statuses'
import { errorStatusCode } from '@stone-js/http-core'
import { AlibabaFcHttpRequest, AlibabaFcHttpResponse, AlibabaFcHttpExecutionContext, AlibabaFcHttpAdapterResponseBuilder } from './declarations'
import {
  ILogger,
  IBlueprint,
  LoggerResolver,
  AdapterErrorContext,
  IAdapterErrorHandler,
  defaultLoggerResolver,
  AdapterEventBuilderType
} from '@stone-js/core'

/**
 * The default error handler for the Alibaba FC HTTP adapter.
 *
 * It logs the error, derives a status code from the (typed) error, negotiates JSON vs plain text
 * from the `Accept` header, and fills the raw-response builder.
 */
export class AlibabaFcHttpErrorHandler implements IAdapterErrorHandler<AlibabaFcHttpRequest, AlibabaFcHttpResponse, AlibabaFcHttpExecutionContext> {
  private readonly logger: ILogger

  /**
   * @param options - The auto-wired blueprint.
   */
  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.logger = blueprint.get<LoggerResolver>('stone.logger.resolver', defaultLoggerResolver)(blueprint)
  }

  /**
   * Handle an adapter-level error.
   *
   * @param error - The error to handle.
   * @param context - The adapter error context.
   * @returns The raw-response builder.
   */
  handle (error: Error, context: AdapterErrorContext<AlibabaFcHttpRequest, AlibabaFcHttpResponse, AlibabaFcHttpExecutionContext>): AdapterEventBuilderType<AlibabaFcHttpResponse> {
    const statusCode = errorStatusCode(error)

    // A 4xx is what the client sent, not a fault of the server: one line at the `info` level, with the
    // message and nothing else. The error object is not logged with it, because its cause can carry the
    // request (an unreadable JSON body holds the raw body), and a stack says nothing about a bad request.
    if (statusCode >= 500) {
      this.logger.error(error.message, { error })
    } else {
      this.logger.info(error.message)
    }

    const message = statuses.message[statusCode] ?? 'Error'
    const wantsJson = this.acceptsJson(context.rawEvent)
    const contentType = wantsJson ? 'application/json' : 'text/plain'
    const body = wantsJson ? JSON.stringify({ statusCode, error: message }) : message

    return (context.rawResponseBuilder as unknown as AlibabaFcHttpAdapterResponseBuilder)
      .add('status', statusCode)
      .add('statusText', message)
      .add('headers', { 'content-type': contentType })
      .add('body', body)
  }

  /**
   * Reads the `Accept` header from FC's plain (case-insensitive) header object.
   *
   * @param request - The FC request.
   * @returns True when the client accepts JSON.
   */
  private acceptsJson (request: AlibabaFcHttpRequest): boolean {
    const raw = request.headers.accept ?? request.headers.Accept
    const accept = Array.isArray(raw) ? raw.join(',') : (raw ?? '')
    return accept.includes('application/json')
  }
}

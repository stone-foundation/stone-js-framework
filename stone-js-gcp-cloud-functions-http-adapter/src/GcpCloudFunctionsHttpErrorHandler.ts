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
import { IncomingMessage, ServerResponse } from 'node:http'
import { HTTP_INTERNAL_SERVER_ERROR } from '@stone-js/http-core'

/**
 * GcpCloudFunctionsHttpErrorHandler options.
 */
export interface GcpCloudFunctionsHttpErrorHandlerOptions {
  blueprint: IBlueprint
}

/**
 * Class representing an GcpCloudFunctionsHttpErrorHandler.
 */
export class GcpCloudFunctionsHttpErrorHandler implements IAdapterErrorHandler<IncomingMessage, ServerResponse, undefined> {
  private readonly logger: ILogger

  /**
   * Create an GcpCloudFunctionsHttpErrorHandler.
   *
   * @param options - GcpCloudFunctionsHttpErrorHandler options.
   */
  constructor ({ blueprint }: GcpCloudFunctionsHttpErrorHandlerOptions) {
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
    context: AdapterErrorContext<IncomingMessage, ServerResponse, undefined>
  ): AdapterEventBuilderType<ServerResponse> {
    this.logger.error(error.message, { error })

    // A typed HTTP error declares its own `statusCode` (http-core's `BadRequestError` is a 400), and a
    // failure with a cause (a body that cannot be parsed) carries the cause's. Reading only
    // `cause.status` answered 500 to a client that sent something malformed.
    const statusCode = (error as any).statusCode ??
      (error.cause as any)?.statusCode ??
      (error.cause as any)?.status ??
      HTTP_INTERNAL_SERVER_ERROR
    const type = accepts(context.rawEvent).type(['json', 'html']) as string | false
    const contentType = mime.getType(type !== false ? type : 'txt') ?? context.rawEvent.headers['content-type'] ?? 'text/plain'
    const headers = new Headers({ 'Content-Type': contentType })

    return context
      .rawResponseBuilder
      .add('headers', headers)
      .add('statusCode', statusCode)
      .add('statusMessage', statuses.message[statusCode])
  }
}

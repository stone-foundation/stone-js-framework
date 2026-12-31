import {
  ILogger,
  IBlueprint,
  LoggerResolver,
  AdapterErrorContext,
  IAdapterErrorHandler,
  defaultLoggerResolver,
  AdapterEventBuilderType
} from '@stone-js/core'
import { NodeConsoleEvent, NodeConsoleExecutionContext, RawResponse } from './declarations'

/**
 * NodeConsoleErrorHandler options.
 */
export interface NodeConsoleErrorHandlerOptions {
  blueprint: IBlueprint
}

/**
 * Class representing an NodeConsoleErrorHandler.
 */
export class NodeConsoleErrorHandler implements IAdapterErrorHandler<NodeConsoleEvent, RawResponse, NodeConsoleExecutionContext> {
  private readonly logger: ILogger

  /**
   * Create an NodeConsoleErrorHandler.
   *
   * @param options - NodeConsoleErrorHandler options.
   */
  constructor ({ blueprint }: NodeConsoleErrorHandlerOptions) {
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
    context: AdapterErrorContext<NodeConsoleEvent, RawResponse, NodeConsoleExecutionContext>
  ): AdapterEventBuilderType<RawResponse> {
    this.logger.error(error.message, { error })

    return context.rawResponseBuilder.add('exitCode', 500)
  }
}

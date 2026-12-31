import { NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { COMMAND_NOT_FOUND_CODE } from '../constants'
import { NodeConsoleAdapterError } from '../errors/NodeConsoleAdapterError'
import { NodeConsoleAdapterContext, NodeConsoleAdapterResponseBuilder } from '../declarations'

/**
 * Middleware for handling raw responses in the Node CLI adapter.
 *
 * This middleware processes outgoing responses and attaches the necessary exit code, and status codes to the raw response.
 */
export class RawResponseMiddleware {
  /**
   * Handles the outgoing response, processes it, and invokes the next middleware in the pipeline.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the processed context.
   * @throws {NodeConsoleAdapterError} If required components are missing in the context.
   */
  async handle (context: NodeConsoleAdapterContext, next: NextMiddleware<NodeConsoleAdapterContext, NodeConsoleAdapterResponseBuilder>): Promise<NodeConsoleAdapterResponseBuilder> {
    const rawResponseBuilder = await next(context)

    if (context.outgoingResponse === undefined || rawResponseBuilder?.add === undefined) {
      throw new NodeConsoleAdapterError('The context is missing required components.')
    }

    rawResponseBuilder
      .add('exitCode', context.outgoingResponse.statusCode ?? COMMAND_NOT_FOUND_CODE)
      .add('statusCode', context.outgoingResponse.statusCode ?? COMMAND_NOT_FOUND_CODE)

    return rawResponseBuilder
  }
}

/**
 * Meta Middleware for processing outgoing responses.
 */
export const MetaRawResponseMiddleware: MetaMiddleware<any, any> = { module: RawResponseMiddleware, isClass: true }

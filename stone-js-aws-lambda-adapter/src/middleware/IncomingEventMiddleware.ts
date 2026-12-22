import { isPlainObject } from '@stone-js/config'
import { NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { AWS_LAMBDA_PLATFORM } from '../constants'
import { AwsLambdaAdapterError } from '../errors/AwsLambdaAdapterError'
import { AwsLambdaAdapterContext, AwsLambdaAdapterResponseBuilder } from '../declarations'

/**
 * Middleware for handling incoming events and transforming them into Stone.js events.
 *
 * This class processes incoming events, extracting relevant data and forwards them to the next middleware in the pipeline.
 * On the way back it gives the Lambda runtime what the handler returned.
 */
export class IncomingEventMiddleware {
  /**
   * Handles the incoming event, processes it, and invokes the next middleware in the pipeline.
   *
   * When the handler returns an object, its properties become the Lambda response, so a queue
   * consumer can answer `{ batchItemFailures: [...] }` and a function invoked directly can return
   * its result. A handler that returns nothing, or something that is not an object, leaves the
   * response empty.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the processed Response Builder.
   * @throws {AwsLambdaAdapterError} If required components are missing in the context.
   */
  async handle (context: AwsLambdaAdapterContext, next: NextMiddleware<AwsLambdaAdapterContext, AwsLambdaAdapterResponseBuilder>): Promise<AwsLambdaAdapterResponseBuilder> {
    if ((context.rawEvent === undefined) || ((context.incomingEventBuilder?.add) === undefined)) {
      throw new AwsLambdaAdapterError('The context is missing required components.')
    }

    context
      .incomingEventBuilder
      .add('metadata', context.rawEvent)
      .add('source', this.getSource(context))

    const rawResponseBuilder = await next(context)
    const returned = context.outgoingResponse?.content

    if (isPlainObject(returned)) {
      Object.entries(returned).forEach(([key, value]) => rawResponseBuilder.add(key, value))
    }

    return rawResponseBuilder
  }

  /**
   * Create the IncomingEventSource from the context.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @returns The Incoming Event Source.
   */
  private getSource (context: AwsLambdaAdapterContext): unknown {
    return {
      rawEvent: context.rawEvent,
      platform: AWS_LAMBDA_PLATFORM,
      rawContext: context.executionContext
    }
  }
}

/**
 * Meta Middleware for processing incoming events.
 */
export const MetaIncomingEventMiddleware: MetaMiddleware<any, any> = { module: IncomingEventMiddleware, isClass: true }

import {
  RawResponse,
  AzureFunctionsEvent,
  AzureFunctionsContext,
  AzureFunctionsAdapterContext,
  AzureFunctionsEventHandlerFunction
} from './declarations'
import {
  Adapter,
  IBlueprint,
  IncomingEvent,
  OutgoingResponse,
  RawResponseOptions,
  AdapterEventBuilder,
  IncomingEventOptions,
  AdapterEventBuilderType,
  AdapterEventHandlerType
} from '@stone-js/core'
import { RawResponseWrapper } from './RawResponseWrapper'
import { AzureFunctionsAdapterError } from './errors/AzureFunctionsAdapterError'

/**
 * Azure Functions Adapter for Stone.js.
 *
 * The `AzureFunctionsAdapter` provides seamless integration between Stone.js applications
 * and the Azure Functions environment. It processes incoming events from Azure Functions,
 * transforms them into `IncomingEvent` instances, and returns a `RawResponse`.
 *
 * This adapter ensures compatibility with Azure Functions's execution model and
 * abstracts the event handling process for Stone.js developers.
 *
 * @template AzureFunctionsEvent - The type of the raw event received from Azure Functions.
 * @template RawResponse - The type of the response to send back to Azure Functions.
 * @template AzureFunctionsContext - The Azure Functions execution context type.
 * @template IncomingEvent - The type of the processed incoming event.
 * @template IncomingEventOptions - Options used to create an incoming event.
 * @template OutgoingResponse - The type of the outgoing response after processing.
 * @template AzureFunctionsAdapterContext - Context type specific to the adapter.
 *
 * @extends Adapter
 *
 * @example
 * ```typescript
 * import { AzureFunctionsAdapter } from '@stone-js/azure-functions-adapter';
 *
 * const adapter = AzureFunctionsAdapter.create({...});
 *
 * const handler = await adapter.run();
 *
 * export { handler };
 * ```
 *
 * @see {@link https://stone-js.com/docs Stone.js Documentation}
 * @see {@link https://docs.aws.amazon.com/lambda/ Azure Functions Documentation}
 */
export class AzureFunctionsAdapter extends Adapter<
AzureFunctionsEvent,
RawResponse,
AzureFunctionsContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
AzureFunctionsAdapterContext
> {
  /**
   * Creates an instance of the `AzureFunctionsAdapter`.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance of `AzureFunctionsAdapter`.
   *
   * @example
   * ```typescript
   * const adapter = AzureFunctionsAdapter.create(blueprint);
   * await adapter.run();
   * ```
   */
  static create (blueprint: IBlueprint): AzureFunctionsAdapter {
    return new this(blueprint)
  }

  /**
   * Executes the adapter and provides an Azure Functions-compatible handler function.
   *
   * The `run` method initializes the adapter and returns a handler function
   * that Azure Functions can invoke. This handler processes events, manages context,
   * and returns the appropriate response.
   *
   * @template ExecutionResultType - The type representing the Azure Functions event handler function.
   * @returns A promise resolving to the Azure Functions handler function.
   * @throws {AzureFunctionsAdapterError} If used outside the Azure Functions environment.
   */
  public async run<ExecutionResultType = AzureFunctionsEventHandlerFunction>(): Promise<ExecutionResultType> {
    await this.onStart()

    const handler = async (rawEvent: AzureFunctionsEvent, executionContext: AzureFunctionsContext): Promise<RawResponse> => {
      return await this.eventListener(rawEvent, executionContext)
    }

    return handler as ExecutionResultType
  }

  /**
   * Initializes the adapter and validates its execution context.
   *
   * Ensures the adapter is running in an Azure Functions environment. If not, it
   * throws an error to prevent misuse.
   *
   * @throws {AzureFunctionsAdapterError} If executed outside an Azure Functions context (e.g., browser).
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new AzureFunctionsAdapterError(
        'This `AzureFunctionsAdapter` must be used only in Azure Functions context.'
      )
    }

    await this.executeHooks('onStart')
  }

  /**
   * Processes an incoming Azure Functions event.
   *
   * This method transforms the raw Azure Functions event into a Stone.js `IncomingEvent`,
   * processes it through the pipeline, and generates a `RawResponse` to send back.
   *
   * @param rawEvent - The raw Azure Functions event to be processed.
   * @param executionContext - The Azure Functions execution context for the event.
   * @returns A promise resolving to the processed `RawResponse`.
   */
  protected async eventListener (rawEvent: AzureFunctionsEvent, executionContext: AzureFunctionsContext): Promise<RawResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const rawResponse: RawResponse = {}

    const context: AzureFunctionsAdapterContext = {
      rawEvent,
      rawResponse,
      executionContext,
      rawResponseBuilder,
      incomingEventBuilder
    }

    let eventHandler: AdapterEventHandlerType<IncomingEvent, OutgoingResponse> | undefined
    let response: RawResponse

    try {
      eventHandler = this.resolveEventHandler()
      await this.executeEventHandlerHooks('onInit', eventHandler)
      response = await this.sendEventThroughDestination(context, eventHandler)
    } catch (error: any) {
      const rawResponseBuilder = await this.handleError(error, context)
      // Pass `eventHandler` so the kernel's `onTerminate` (log flush, connection close) runs on the
      // error path too, the core only fires it when the handler is provided.
      response = await this.buildRawResponse({ ...context, rawResponseBuilder }, eventHandler)
    }

    // Once the invocation is fully wound down (response built, `onTerminate` run), fail it if
    // `handleError` marked it as failed. The same check serves both ways an error gets here: the
    // one `sendEventThroughDestination` already turned into a response, and the one thrown before it.
    if (context.failure !== undefined) { throw context.failure }

    return response
  }

  /**
   * Handles an error raised while processing an invocation.
   *
   * The core's `sendEventThroughDestination` catches whatever the event handler throws, turns it
   * into a response and returns it, so from the platform's side a failed invocation looks like a
   * success. Azure only treats a trigger invocation (Queue Storage, Service Bus, Event Grid, Event Hub, Timer, Blob) as failed
   * when the handler REJECTS, so a swallowed error means an acknowledged event and a silent loss of
   * data (retry policy, poison queue). This override lets the error be handled as usual (hooks, error
   * handler, logging) and then marks the invocation as failed, so `eventListener` rejects with the
   * original error after the response is built and the kernel has terminated.
   *
   * It rejects by default. An app that manages failures itself opts out with
   * `rethrowOnError: false` on its adapter configuration.
   *
   * @param error - The error to handle.
   * @param context - The adapter context of the invocation.
   * @returns The raw response builder produced by the error handler.
   */
  protected async handleError (error: Error, context: AzureFunctionsAdapterContext): Promise<AdapterEventBuilderType<RawResponse>> {
    const rawResponseBuilder = await super.handleError(error, context)

    if (this.blueprint.get<boolean>('stone.adapter.rethrowOnError', true)) {
      context.failure = error
    }

    return rawResponseBuilder
  }
}

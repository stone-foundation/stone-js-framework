import {
  RawResponse,
  GcpCloudFunctionsEvent,
  GcpCloudFunctionsContext,
  GcpCloudFunctionsAdapterContext,
  GcpCloudFunctionsEventHandlerFunction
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
import { GcpCloudFunctionsAdapterError } from './errors/GcpCloudFunctionsAdapterError'

/**
 * GCP Cloud Functions Adapter for Stone.js.
 *
 * The `GcpCloudFunctionsAdapter` provides seamless integration between Stone.js applications
 * and the GCP Cloud Functions environment. It processes incoming events from GCP Cloud Functions,
 * transforms them into `IncomingEvent` instances, and returns a `RawResponse`.
 *
 * This adapter ensures compatibility with GCP Cloud Functions's execution model and
 * abstracts the event handling process for Stone.js developers.
 *
 * @template GcpCloudFunctionsEvent - The type of the raw event received from GCP Cloud Functions.
 * @template RawResponse - The type of the response to send back to GCP Cloud Functions.
 * @template GcpCloudFunctionsContext - The GCP Cloud Functions execution context type.
 * @template IncomingEvent - The type of the processed incoming event.
 * @template IncomingEventOptions - Options used to create an incoming event.
 * @template OutgoingResponse - The type of the outgoing response after processing.
 * @template GcpCloudFunctionsAdapterContext - Context type specific to the adapter.
 *
 * @extends Adapter
 *
 * @example
 * ```typescript
 * import { GcpCloudFunctionsAdapter } from '@stone-js/gcp-cloud-functions-adapter';
 *
 * const adapter = GcpCloudFunctionsAdapter.create({...});
 *
 * const handler = await adapter.run();
 *
 * export { handler };
 * ```
 *
 * @see {@link https://stone-js.com/docs Stone.js Documentation}
 * @see {@link https://docs.aws.amazon.com/lambda/ GCP Cloud Functions Documentation}
 */
export class GcpCloudFunctionsAdapter extends Adapter<
GcpCloudFunctionsEvent,
RawResponse,
GcpCloudFunctionsContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
GcpCloudFunctionsAdapterContext
> {
  /**
   * Creates an instance of the `GcpCloudFunctionsAdapter`.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance of `GcpCloudFunctionsAdapter`.
   *
   * @example
   * ```typescript
   * const adapter = GcpCloudFunctionsAdapter.create(blueprint);
   * await adapter.run();
   * ```
   */
  static create (blueprint: IBlueprint): GcpCloudFunctionsAdapter {
    return new this(blueprint)
  }

  /**
   * Executes the adapter and provides an GCP Cloud Functions-compatible handler function.
   *
   * The `run` method initializes the adapter and returns a handler function
   * that GCP Cloud Functions can invoke. This handler processes events, manages context,
   * and returns the appropriate response.
   *
   * @template ExecutionResultType - The type representing the GCP Cloud Functions event handler function.
   * @returns A promise resolving to the GCP Cloud Functions handler function.
   * @throws {GcpCloudFunctionsAdapterError} If used outside the GCP Cloud Functions environment.
   */
  public async run<ExecutionResultType = GcpCloudFunctionsEventHandlerFunction>(): Promise<ExecutionResultType> {
    await this.onStart()

    // The Functions Framework reads `handler.length` to choose how it waits for the function: a
    // CloudEvent function that declares more than one parameter is callback-style, the framework hands
    // it a callback and sends no response until it is called, which this handler never does. So the
    // handler declares one parameter, the event, and takes the optional 1st-gen background context
    // (the second argument of `(data, context)`) from the rest, which `length` does not count.
    const handler = async (rawEvent: GcpCloudFunctionsEvent, ...rest: [GcpCloudFunctionsContext?]): Promise<RawResponse> => {
      return await this.eventListener(rawEvent, rest[0])
    }

    return handler as ExecutionResultType
  }

  /**
   * Initializes the adapter and validates its execution context.
   *
   * Ensures the adapter is running in an GCP Cloud Functions environment. If not, it
   * throws an error to prevent misuse.
   *
   * @throws {GcpCloudFunctionsAdapterError} If executed outside an GCP Cloud Functions context (e.g., browser).
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new GcpCloudFunctionsAdapterError(
        'This `GcpCloudFunctionsAdapter` must be used only in GCP Cloud Functions context.'
      )
    }

    await this.executeHooks('onStart')
  }

  /**
   * Processes an incoming GCP Cloud Functions event.
   *
   * This method transforms the raw GCP Cloud Functions event into a Stone.js `IncomingEvent`,
   * processes it through the pipeline, and generates a `RawResponse` to send back.
   *
   * @param rawEvent - The raw GCP Cloud Functions event to be processed.
   * @param executionContext - The GCP Cloud Functions execution context for the event.
   * @returns A promise resolving to the processed `RawResponse`.
   */
  protected async eventListener (rawEvent: GcpCloudFunctionsEvent, executionContext?: GcpCloudFunctionsContext): Promise<RawResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const rawResponse: RawResponse = {}

    const context: GcpCloudFunctionsAdapterContext = {
      rawEvent,
      rawResponse,
      // CloudEvent handlers receive no separate context; fall back to an empty one.
      executionContext: executionContext ?? {},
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
   * success. GCP only treats an event-driven invocation (Pub/Sub, Cloud Storage, Eventarc, schedulers) as failed
   * when the handler REJECTS, so a swallowed error means an acknowledged event and a silent loss of
   * data (retry policy). This override lets the error be handled as usual (hooks, error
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
  protected async handleError (error: Error, context: GcpCloudFunctionsAdapterContext): Promise<AdapterEventBuilderType<RawResponse>> {
    const rawResponseBuilder = await super.handleError(error, context)

    if (this.blueprint.get<boolean>('stone.adapter.rethrowOnError', true)) {
      context.failure = error
    }

    return rawResponseBuilder
  }
}

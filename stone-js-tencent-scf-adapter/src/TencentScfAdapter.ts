import {
  RawResponse,
  TencentScfEvent,
  TencentScfContext,
  TencentScfAdapterContext,
  TencentScfEventHandlerFunction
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
import { TencentScfAdapterError } from './errors/TencentScfAdapterError'

/**
 * Tencent SCF Adapter for Stone.js.
 *
 * The `TencentScfAdapter` provides seamless integration between Stone.js applications
 * and the Tencent SCF environment. It processes incoming events from Tencent SCF,
 * transforms them into `IncomingEvent` instances, and returns a `RawResponse`.
 *
 * This adapter ensures compatibility with Tencent SCF's execution model and
 * abstracts the event handling process for Stone.js developers.
 *
 * @template TencentScfEvent - The type of the raw event received from Tencent SCF.
 * @template RawResponse - The type of the response to send back to Tencent SCF.
 * @template TencentScfContext - The Tencent SCF execution context type.
 * @template IncomingEvent - The type of the processed incoming event.
 * @template IncomingEventOptions - Options used to create an incoming event.
 * @template OutgoingResponse - The type of the outgoing response after processing.
 * @template TencentScfAdapterContext - Context type specific to the adapter.
 *
 * @extends Adapter
 *
 * @example
 * ```typescript
 * import { TencentScfAdapter } from '@stone-js/tencent-scf-adapter';
 *
 * const adapter = TencentScfAdapter.create({...});
 *
 * const handler = await adapter.run();
 *
 * export { handler };
 * ```
 *
 * @see {@link https://stone-js.com/docs Stone.js Documentation}
 * @see {@link https://docs.aws.amazon.com/lambda/ Tencent SCF Documentation}
 */
export class TencentScfAdapter extends Adapter<
TencentScfEvent,
RawResponse,
TencentScfContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
TencentScfAdapterContext
> {
  /**
   * Creates an instance of the `TencentScfAdapter`.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance of `TencentScfAdapter`.
   *
   * @example
   * ```typescript
   * const adapter = TencentScfAdapter.create(blueprint);
   * await adapter.run();
   * ```
   */
  static create (blueprint: IBlueprint): TencentScfAdapter {
    return new this(blueprint)
  }

  /**
   * Executes the adapter and provides an Tencent SCF-compatible handler function.
   *
   * The `run` method initializes the adapter and returns a handler function
   * that Tencent SCF can invoke. This handler processes events, manages context,
   * and returns the appropriate response.
   *
   * @template ExecutionResultType - The type representing the Tencent SCF event handler function.
   * @returns A promise resolving to the Tencent SCF handler function.
   * @throws {TencentScfAdapterError} If used outside the Tencent SCF environment.
   */
  public async run<ExecutionResultType = TencentScfEventHandlerFunction>(): Promise<ExecutionResultType> {
    await this.onStart()

    const handler = async (rawEvent: TencentScfEvent, executionContext: TencentScfContext): Promise<RawResponse> => {
      return await this.eventListener(rawEvent, executionContext)
    }

    return handler as ExecutionResultType
  }

  /**
   * Initializes the adapter and validates its execution context.
   *
   * Ensures the adapter is running in an Tencent SCF environment. If not, it
   * throws an error to prevent misuse.
   *
   * @throws {TencentScfAdapterError} If executed outside an Tencent SCF context (e.g., browser).
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new TencentScfAdapterError(
        'This `TencentScfAdapter` must be used only in Tencent SCF context.'
      )
    }

    await this.executeHooks('onStart')
  }

  /**
   * Processes an incoming Tencent SCF event.
   *
   * This method transforms the raw Tencent SCF event into a Stone.js `IncomingEvent`,
   * processes it through the pipeline, and generates a `RawResponse` to send back.
   *
   * @param rawEvent - The raw Tencent SCF event to be processed.
   * @param executionContext - The Tencent SCF execution context for the event.
   * @returns A promise resolving to the processed `RawResponse`.
   */
  protected async eventListener (rawEvent: TencentScfEvent, executionContext: TencentScfContext): Promise<RawResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const rawResponse: RawResponse = {}

    const context: TencentScfAdapterContext = {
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
   * success. Tencent SCF only treats an event invocation (COS, CMQ/TDMQ, Timer, CKafka) as failed
   * when the handler REJECTS, so a swallowed error means an acknowledged event and a silent loss of
   * data (retry policy, dead-letter queue). This override lets the error be handled as usual (hooks, error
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
  protected async handleError (error: Error, context: TencentScfAdapterContext): Promise<AdapterEventBuilderType<RawResponse>> {
    const rawResponseBuilder = await super.handleError(error, context)

    if (this.blueprint.get<boolean>('stone.adapter.rethrowOnError', true)) {
      context.failure = error
    }

    return rawResponseBuilder
  }
}

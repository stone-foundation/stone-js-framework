import { TestClient } from './TestClient'
import { TestAdapterContext, TestExecutionContext } from './declarations'
import {
  Adapter,
  IBlueprint,
  IncomingEvent,
  OutgoingResponse,
  AdapterEventBuilder,
  IRawResponseWrapper,
  IncomingEventOptions,
  OutgoingResponseOptions,
  AdapterEventHandlerType
} from '@stone-js/core'

/**
 * An in-memory adapter used only for tests.
 *
 * Instead of a server, `run()` returns a {@link TestClient} whose `send` pushes a caller-supplied
 * `IncomingEvent` straight through the real adapter + kernel pipeline and returns the resulting
 * `OutgoingResponse`. There is no request normalisation (you provide a ready event) and the raw
 * response IS the outgoing response, so assertions see exactly what your handlers produced. When the
 * failure comes before the event handler, the response is the one the platform's adapter error
 * handler built, read as an `OutgoingResponse`.
 */
export class TestAdapter extends Adapter<
IncomingEvent,
OutgoingResponse,
TestExecutionContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
TestAdapterContext
> {
  /**
   * @param blueprint - The application blueprint.
   * @returns A new adapter instance.
   */
  static create (blueprint: IBlueprint): TestAdapter {
    return new this(blueprint)
  }

  /**
   * Start the adapter and return a test client.
   *
   * @returns The test client.
   */
  async run<ExecutionResultType = TestClient>(): Promise<ExecutionResultType> {
    await this.onStart()
    return new TestClient(async (event) => await this.dispatch(event)) as ExecutionResultType
  }

  /**
   * Lifecycle hook run once before the first dispatch.
   */
  protected async onStart (): Promise<void> {
    await this.executeHooks('onStart')
  }

  /**
   * Dispatch one event through the kernel and return the outgoing response.
   *
   * @param event - The incoming event.
   * @returns The outgoing response.
   */
  protected async dispatch (event: IncomingEvent): Promise<OutgoingResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: () => event
    })

    // The raw response of a test is an `OutgoingResponse`. A handler that ran produces it, and this
    // builder is never asked. When the failure came before the handler, the platform's adapter error
    // handler fills this builder instead (a status code, a message), exactly as it does in production:
    // the options it collected are read as the response, and `buildRawResponse` asks for it.
    const rawResponseBuilder = AdapterEventBuilder.create<Record<PropertyKey, unknown>, IRawResponseWrapper<OutgoingResponse>>({
      resolver: (options) => ({ respond: () => OutgoingResponse.create(options as OutgoingResponseOptions) })
    })

    const context: TestAdapterContext = { rawEvent: event, executionContext: {}, incomingEventBuilder, rawResponseBuilder }

    const eventHandler = this.resolveEventHandler()
    await this.executeEventHandlerHooks('onInit', eventHandler)
    return await this.sendEventThroughDestination(context, eventHandler)
  }

  /**
   * The raw response for a test IS the outgoing response the handlers produced.
   *
   * It is the base adapter's method with that one difference, so the lifecycle is the production one:
   * `onBuildingRawResponse` first, then the response, then the kernel's `onTerminate` (log flush,
   * connection close), which the base adapter raises from here and which a test that overrode this
   * method without it never saw.
   *
   * @param context - The adapter context.
   * @param eventHandler - The event handler that ran, whose `onTerminate` hook is raised. The base
   * adapter passes it on every path this adapter takes.
   * @returns The outgoing response.
   */
  protected async buildRawResponse (
    context: TestAdapterContext,
    eventHandler: AdapterEventHandlerType<IncomingEvent, OutgoingResponse>
  ): Promise<OutgoingResponse> {
    await this.executeHooks('onBuildingRawResponse', context)

    // No response from the handler means the failure came before it: the answer is what the error
    // handler put in the raw response builder, never `undefined`.
    const response = context.outgoingResponse ?? await context.rawResponseBuilder.build().respond()

    await this.executeEventHandlerHooks('onTerminate', eventHandler)

    return response
  }
}

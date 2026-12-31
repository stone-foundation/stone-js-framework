import {
  Adapter,
  IBlueprint,
  IncomingEvent,
  OutgoingResponse,
  RawResponseOptions,
  AdapterEventBuilder,
  IncomingEventOptions,
  AdapterEventHandlerType
} from '@stone-js/core'
import {
  RawWsResponse,
  LambdaContext,
  AwsApiGatewayWsEvent,
  AwsApiGatewayWsAdapterContext,
  AwsApiGatewayWsHandlerFunction
} from './declarations'
import { parseFrame, managementEndpoint } from './utils'
import { RawResponseWrapper } from './RawResponseWrapper'
import { APIGW_WS_CONNECT, APIGW_WS_DISCONNECT, APIGW_WS_MESSAGE } from './constants'
import { AwsApiGatewayWsAdapterError } from './errors/AwsApiGatewayWsAdapterError'
import {
  Connection,
  ConnectionStore,
  RealtimeManager,
  eventKey,
  CONNECT as KEY_CONNECT,
  DISCONNECT as KEY_DISCONNECT,
  MESSAGE as KEY_MESSAGE,
  ERROR as KEY_ERROR,
  SUBSCRIBE as KEY_SUBSCRIBE,
  UNSUBSCRIBE as KEY_UNSUBSCRIBE
} from '@stone-js/realtime'

const OK: RawWsResponse = { statusCode: 200 }

/** The kernel a socket event is run through. */
type EventHandler = AdapterEventHandlerType<IncomingEvent, OutgoingResponse>

/**
 * AWS API Gateway WebSocket adapter for Stone.js.
 *
 * API Gateway invokes a fresh Lambda per socket event, so this adapter maps `requestContext.eventType`
 * (`CONNECT` / `DISCONNECT` / `MESSAGE`) into a keyed `IncomingEvent` and runs it through the kernel,
 * where the light key-router from `@stone-js/router` routes it to the matching `@On*` gateway method,
 * the same pattern as every adapter. It maintains the shared connection store (DynamoDB in production);
 * replies to clients go through the API Gateway Management API (see {@link AwsApiGatewayWsBroadcaster}),
 * the management endpoint taken from each event.
 */
export class AwsApiGatewayWsAdapter extends Adapter<
AwsApiGatewayWsEvent,
RawWsResponse,
LambdaContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
AwsApiGatewayWsAdapterContext
> {
  /**
   * Create an AwsApiGatewayWsAdapter.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance.
   */
  static create (blueprint: IBlueprint): AwsApiGatewayWsAdapter {
    return new this(blueprint)
  }

  /**
   * Initialize and return the Lambda handler API Gateway invokes.
   *
   * @returns The handler.
   */
  public async run<ExecutionResultType = AwsApiGatewayWsHandlerFunction>(): Promise<ExecutionResultType> {
    await this.onStart()
    const handler = async (event: AwsApiGatewayWsEvent, context: LambdaContext): Promise<RawWsResponse> => {
      return await this.eventListener(event, context)
    }
    return handler as ExecutionResultType
  }

  /**
   * Validate the runtime context and run the start hooks.
   *
   * @throws {AwsApiGatewayWsAdapterError} When used outside a Node.js/Lambda context.
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new AwsApiGatewayWsAdapterError('This `AwsApiGatewayWsAdapter` must be used only in an AWS Lambda context.')
    }
    await this.executeHooks('onStart')
  }

  /**
   * Route one API Gateway WebSocket event by its lifecycle type.
   *
   * The application is initialized first, once for this invocation, because everything the adapter does
   * with the realtime module depends on what that initialization publishes. A Lambda container that has
   * just started has no realtime manager until then: a connection written to the store before it was
   * dropped without a trace, and so was every subscription, cancellation and `$disconnect` that happened
   * to be the first event its container saw.
   *
   * @param event - The raw event.
   * @param context - The Lambda execution context.
   * @returns The raw response (an ack for API Gateway).
   * @throws When the application cannot initialize (no event handler, a provider that fails to register):
   * the invocation fails, instead of acknowledging an event nothing was done with.
   */
  protected async eventListener (event: AwsApiGatewayWsEvent, context: LambdaContext): Promise<RawWsResponse> {
    const eventHandler = await this.initialize(event)

    const connection: Connection = { id: event.requestContext.connectionId }

    switch (event.requestContext.eventType) {
      case APIGW_WS_CONNECT:
        await this.store()?.add(connection)
        await this.dispatch(context, connection, KEY_CONNECT, undefined, eventHandler)
        return OK
      case APIGW_WS_DISCONNECT:
        await this.store()?.remove(connection.id)
        await this.dispatch(context, connection, KEY_DISCONNECT, undefined, eventHandler)
        return OK
      case APIGW_WS_MESSAGE:
        return await this.handleMessage(event, context, connection, eventHandler)
      default:
        return OK
    }
  }

  /**
   * Initialize the application for one invocation, and point the broadcaster at its endpoint.
   *
   * The kernel built here is the one every event of the invocation runs through, and it is discarded with
   * it: nothing of it is kept for the next invocation, whose own initialization publishes its own realtime
   * manager. What outlives an invocation is what the store holds, which is the driver's. The endpoint is
   * set on the broadcaster of the manager this initialization has just published, the one a gateway
   * broadcasts through: set earlier, it reached the previous invocation's broadcaster, or none at all.
   *
   * @param event - The raw event.
   * @returns The initialized kernel.
   */
  protected async initialize (event: AwsApiGatewayWsEvent): Promise<EventHandler> {
    const eventHandler = this.resolveEventHandler()
    await this.executeEventHandlerHooks('onInit', eventHandler)
    this.useEndpoint(event)
    return eventHandler
  }

  /**
   * Handle a `MESSAGE` event: control frames update presence; every frame is routed through the kernel.
   *
   * @param event - The raw event.
   * @param context - The Lambda execution context.
   * @param connection - The connection.
   * @param eventHandler - The kernel initialized for this invocation.
   * @returns The raw response.
   */
  protected async handleMessage (
    event: AwsApiGatewayWsEvent,
    context: LambdaContext,
    connection: Connection,
    eventHandler?: EventHandler
  ): Promise<RawWsResponse> {
    const frame = parseFrame(event.body)

    if (frame === undefined) {
      await this.dispatch(context, connection, KEY_ERROR, new AwsApiGatewayWsAdapterError('Malformed WebSocket frame.'), eventHandler)
      return { statusCode: 400 }
    }

    if (frame.type === 'subscribe' && typeof frame.channel === 'string') {
      await this.store()?.subscribe(connection.id, frame.channel)
      await this.dispatch(context, connection, KEY_SUBSCRIBE, frame.channel, eventHandler)
      return OK
    }

    if (frame.type === 'unsubscribe' && typeof frame.channel === 'string') {
      await this.store()?.unsubscribe(connection.id, frame.channel)
      await this.dispatch(context, connection, KEY_UNSUBSCRIBE, frame.channel, eventHandler)
      return OK
    }

    await this.dispatch(context, connection, KEY_MESSAGE, frame, eventHandler)
    if (typeof frame.channel === 'string' && typeof frame.event === 'string') {
      await this.dispatch(context, connection, eventKey(frame.channel, frame.event), frame.payload, eventHandler)
    }

    return OK
  }

  /**
   * Normalize a socket event into an `IncomingEvent` and route it through the kernel.
   *
   * @param context - The Lambda execution context.
   * @param connection - The connection.
   * @param key - The routing key (a lifecycle key or `event:<channel>:<event>`).
   * @param payload - The payload carried to the handler.
   * @param initialized - The kernel initialized for this invocation. Without one, the event is run through
   * a kernel initialized for it alone.
   * @returns The raw response.
   */
  protected async dispatch (
    context: LambdaContext,
    connection: Connection,
    key: string,
    payload?: unknown,
    initialized?: EventHandler
  ): Promise<RawWsResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const adapterContext: AwsApiGatewayWsAdapterContext = {
      // The kernel event is normalized to a keyed routing event (not the raw API Gateway event);
      // the light router reads the key from `detail-type` and the payload from `detail`.
      rawEvent: { 'detail-type': key, detail: payload, connection } as unknown as AwsApiGatewayWsEvent,
      rawResponse: {},
      rawResponseBuilder,
      incomingEventBuilder,
      executionContext: context
    }

    let eventHandler: EventHandler | undefined = initialized

    try {
      if (eventHandler === undefined) {
        eventHandler = this.resolveEventHandler()
        await this.executeEventHandlerHooks('onInit', eventHandler)
      }
      return await this.sendEventThroughDestination(adapterContext, eventHandler)
    } catch (error: any) {
      const builder = await this.handleError(error, adapterContext)
      return await this.buildRawResponse({ ...adapterContext, rawResponseBuilder: builder }, eventHandler)
    }
  }

  /**
   * Point the broadcaster at this event's management endpoint (when it supports it).
   *
   * It targets the realtime manager that is published when it runs, so it runs once the application has
   * initialized.
   *
   * @param event - The raw event.
   */
  protected useEndpoint (event: AwsApiGatewayWsEvent): void {
    const endpoint = managementEndpoint(event)
    const broadcaster = RealtimeManager.getInstance()?.connection() as { useEndpoint?: (endpoint: string) => void } | undefined
    if (endpoint !== undefined && typeof broadcaster?.useEndpoint === 'function') {
      broadcaster.useEndpoint(endpoint)
    }
  }

  /**
   * The shared connection store the broadcaster reads, if realtime is enabled.
   *
   * Read from the manager published by the initialization of the invocation in progress, every time it
   * is asked: the adapter keeps no store of its own from one event to the next.
   *
   * @returns The store, or `undefined`.
   */
  protected store (): ConnectionStore | undefined {
    return (RealtimeManager.getInstance()?.connection() as { store?: ConnectionStore } | undefined)?.store
  }
}

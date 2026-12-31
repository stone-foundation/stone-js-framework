import { EventBusError } from '../errors/EventBusError'
import { EmitOptions, EventBusConnection, EventBridgeOptions } from '../declarations'

/** One `PutEvents` result entry: an `EventId` when accepted, an `ErrorCode` and `ErrorMessage` when refused. */
interface PutEventsResultEntry {
  EventId?: string
  ErrorCode?: string
  ErrorMessage?: string
}

/** The part of a `PutEvents` response that carries the verdict. */
interface PutEventsResult {
  FailedEntryCount?: number
  Entries?: PutEventsResultEntry[]
}

/**
 * AWS EventBridge bus connection.
 *
 * Publishes each event as a `PutEvents` entry (`Source`, `DetailType`, `Detail`) on the configured
 * event bus. The domain emits; EventBridge rules fan out to targets (Lambda, SQS, ...), where the
 * listener side (the light key-router from `@stone-js/router`, via `@BusListener`) routes the event
 * to its `@OnBusEvent` handler. `@aws-sdk/client-eventbridge` is imported lazily as an optional peer.
 *
 * `PutEvents` answers HTTP 200 even when it refuses an entry (throttling, a malformed entry, ...): the
 * verdict is in the response body. `emit` rejects with an {@link EventBusError} when an entry was refused,
 * so a caller never mistakes an unpublished event for a published one.
 */
export class EventBridgeEventBus implements EventBusConnection {
  readonly name: string

  private readonly source: string
  private readonly busName: string
  private readonly options: EventBridgeOptions
  private resolved?: Promise<{ client: any, PutEventsCommand: any }>

  /**
   * Create an EventBridge connection.
   *
   * @param options - The connection options.
   * @returns A new connection.
   */
  static create (options: EventBridgeOptions): EventBridgeEventBus {
    return new this(options)
  }

  /**
   * @param options - The connection options.
   */
  constructor (options: EventBridgeOptions) {
    this.options = options
    this.name = options.name ?? 'eventbridge'
    this.source = options.source ?? 'stone.app'
    this.busName = options.busName ?? 'default'
  }

  /**
   * @inheritdoc
   * @throws {EventBusError} When EventBridge refuses the entry (`FailedEntryCount > 0`). The error's `code` is
   * the entry's `ErrorCode`, and its `metadata` carries `ErrorCode`, `ErrorMessage` and the response `Entries`.
   */
  async emit <T = unknown>(name: string, payload?: T, options: EmitOptions = {}): Promise<void> {
    const { client, PutEventsCommand } = await this.resolve()
    const result: PutEventsResult | undefined = await client.send(new PutEventsCommand({
      Entries: [{
        Source: options.source ?? this.source,
        DetailType: options.detailType ?? name,
        Detail: JSON.stringify(payload ?? {}),
        EventBusName: this.busName
      }]
    }))

    if ((result?.FailedEntryCount ?? 0) > 0) {
      const entries = result?.Entries ?? []
      const { ErrorCode, ErrorMessage } = entries.find((entry) => entry?.ErrorCode !== undefined) ?? {}
      const reason = [ErrorCode, ErrorMessage].filter((part) => part !== undefined).join(': ')
      // A response that counts a failure without naming the error still refuses the event, with no reason to add.
      const because = reason === '' ? '' : `: ${reason}`
      throw new EventBusError(
        `EventBridge refused the event "${name}" on bus "${this.busName}"${because}`,
        { code: ErrorCode, metadata: { ErrorCode, ErrorMessage, Entries: entries } }
      )
    }
  }

  /**
   * Lazily build (and memoize) the client and command.
   *
   * The client is kept on this connection: a connection belongs to the container that registered it,
   * so the client lives and dies with it and is built once however many events it emits.
   *
   * @returns The client and the `PutEventsCommand` constructor.
   * @throws {EventBusError} When the AWS SDK is not installed.
   */
  private async resolve (): Promise<{ client: any, PutEventsCommand: any }> {
    this.resolved = this.resolved ?? this.load()
    return await this.resolved
  }

  /**
   * Import the SDK and build the client, unless one was injected.
   *
   * @returns The client and the `PutEventsCommand` constructor.
   * @throws {EventBusError} When the AWS SDK is not installed.
   */
  private async load (): Promise<{ client: any, PutEventsCommand: any }> {
    const { EventBridgeClient, PutEventsCommand } = await import('@aws-sdk/client-eventbridge').catch(() => {
      throw new EventBusError('The EventBridge driver requires "@aws-sdk/client-eventbridge". Install it: npm i @aws-sdk/client-eventbridge')
    })
    const client = this.options.client ?? new EventBridgeClient(this.options.region !== undefined ? { region: this.options.region } : {})
    return { client, PutEventsCommand }
  }
}

import { LOCAL } from './constants'
import { EventBusError } from './errors/EventBusError'
import { EmitOptions, EventBusConnection, IEventBus } from './declarations'

/** Why `setInstance` and `getInstance` answer with an error. */
const NO_PROCESS_WIDE_MANAGER = 'The event bus is not kept process-wide: it is built for each event. ' +
  "Ask the container for it instead, with `constructor ({ eventBus })` or `container.make('eventBus')`."

/** A factory that lazily builds an {@link EventBusConnection}. */
export type EventBusConnectionThunk = () => EventBusConnection

/**
 * Multi-connection event bus.
 *
 * Publishes to one or more target connections (`emit(name, payload, { targets: ['local', 'eventbridge'] })`, a target being the name of a connection),
 * so the same domain code reaches in-process listeners in a monolith and a cloud bus when distributed.
 * The manager is built for each event and bound in the container as `eventBus`: the framework keeps
 * no instance of it between two events.
 */
export class EventBusManager implements IEventBus {
  private defaultConnection: string
  private defaultTargets: string[]
  private readonly connections = new Map<string, EventBusConnection>()
  private readonly factories = new Map<string, EventBusConnectionThunk>()

  /**
   * Create an EventBusManager.
   *
   * @param defaultConnection - The default connection name.
   * @param defaultTargets - The default emit targets.
   * @returns A new manager.
   */
  static create (defaultConnection: string = LOCAL, defaultTargets: string[] = [LOCAL]): EventBusManager {
    return new this(defaultConnection, defaultTargets)
  }

  /**
   * @param defaultConnection - The default connection name.
   * @param defaultTargets - The default emit targets.
   */
  constructor (defaultConnection: string = LOCAL, defaultTargets: string[] = [LOCAL]) {
    this.defaultConnection = defaultConnection
    this.defaultTargets = defaultTargets
  }

  /**
   * Used to register a process-wide default manager. There is none any more.
   *
   * The framework keeps no state between two events, and a manager kept in the process was the last
   * event's: under concurrency, another event's. Nothing read it, and the provider no longer writes it.
   *
   * @deprecated Ask the container for the bus of the event: `constructor ({ eventBus })`.
   * @throws {EventBusError} Always, so code that still relies on it finds out instead of being told nothing.
   */
  static setInstance (_manager?: EventBusManager): void {
    throw new EventBusError(NO_PROCESS_WIDE_MANAGER)
  }

  /**
   * Used to answer the process-wide default manager. There is none any more.
   *
   * @deprecated Ask the container for the bus of the event: `constructor ({ eventBus })`.
   * @throws {EventBusError} Always, so code that still relies on it finds out instead of being told nothing.
   */
  static getInstance (): EventBusManager | undefined {
    throw new EventBusError(NO_PROCESS_WIDE_MANAGER)
  }

  /**
   * Register a ready-made connection.
   *
   * @param name - The connection name.
   * @param connection - The connection.
   * @returns This manager for chaining.
   */
  register (name: string, connection: EventBusConnection): this {
    this.connections.set(name, connection)
    return this
  }

  /**
   * Register a lazy factory for a connection (built on first access).
   *
   * @param name - The connection name.
   * @param factory - The connection factory.
   * @returns This manager for chaining.
   */
  registerFactory (name: string, factory: EventBusConnectionThunk): this {
    this.factories.set(name, factory)
    return this
  }

  /**
   * Set the default connection name.
   *
   * @param name - The connection name.
   * @returns This manager for chaining.
   */
  setDefaultConnection (name: string): this {
    this.defaultConnection = name
    return this
  }

  /**
   * Set the default emit targets.
   *
   * @param targets - The target connection names.
   * @returns This manager for chaining.
   */
  setDefaultTargets (targets: string[]): this {
    this.defaultTargets = targets
    return this
  }

  /**
   * Resolve a connection by name (defaults to the default connection).
   *
   * @param name - The connection name.
   * @returns The resolved connection.
   * @throws {EventBusError} When no connection/factory is registered under the name.
   */
  connection (name?: string): EventBusConnection {
    const connectionName = name ?? this.defaultConnection

    const existing = this.connections.get(connectionName)
    if (existing !== undefined) { return existing }

    const factory = this.factories.get(connectionName)
    if (factory === undefined) {
      throw new EventBusError(`No event-bus connection registered under "${connectionName}".`)
    }

    const connection = factory()
    this.connections.set(connectionName, connection)
    return connection
  }

  /**
   * Whether a connection (instance or factory) is registered under the name.
   *
   * @param name - The connection name.
   * @returns True if registered.
   */
  has (name: string): boolean {
    return this.connections.has(name) || this.factories.has(name)
  }

  /**
   * @inheritdoc
   *
   * Targets are published to one after the other, in order, and every target is attempted: a target
   * that fails never keeps the next ones from receiving the event. Once all have been tried, `emit`
   * rejects, with the target's own error when a single target failed, or with an `AggregateError`
   * (one error per failed target, in target order) when several did. This is the same contract as
   * the application `EventEmitter`'s listeners.
   */
  async emit <T = unknown>(name: string, payload?: T, options: EmitOptions = {}): Promise<void> {
    const targets = options.targets ?? this.defaultTargets
    const failures: Array<{ target: string, error: unknown }> = []

    for (const target of targets) {
      try {
        await this.connection(target).emit(name, payload, options)
      } catch (error) {
        failures.push({ target, error })
      }
    }

    if (failures.length === 1) { throw failures[0].error }
    if (failures.length > 1) {
      throw new AggregateError(
        failures.map(({ error }) => error),
        `${failures.length} event-bus targets failed for event "${name}": ${failures.map(({ target }) => target).join(', ')}.`
      )
    }
  }
}

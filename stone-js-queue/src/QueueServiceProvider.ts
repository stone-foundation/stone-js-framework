import { Worker } from './Worker'
import { JobRegistry } from './JobRegistry'
import { QueueManager } from './QueueManager'
import { MemoryQueue } from './drivers/MemoryQueue'
import { RedisQueue } from './drivers/RedisQueue'
import { QueueError } from './errors/QueueError'
import { ON_JOB_KEY } from './decorators/OnJob'
import { collectKeyHandlers } from '@stone-js/router'
import { ClassType, IBlueprint, IContainer, ILogger, IServiceProvider, Promiseable } from '@stone-js/core'
import { QueueConfig, QueueConnection, ConnectionConfig, JobHandlerMeta, JobHandlerType, QueueConnectionFactory } from './declarations'

/**
 * Built-in connection factories, keyed by driver name. `memory` needs nothing; `redis` imports
 * `ioredis` lazily as an optional peer dependency.
 */
const DRIVERS: Record<string, QueueConnectionFactory> = {
  memory: (config) => MemoryQueue.create(config),
  redis: (config) => RedisQueue.create(config as any)
}

/**
 * Wires the queue into the container.
 *
 * From `stone.queue` it builds a {@link QueueManager} (with a default `memory` connection), a
 * {@link JobRegistry} populated from the configured/decorated handlers, and a {@link Worker}; then
 * publishes the manager and registry process-wide and binds `queueManager`, `queue` (default
 * connection), `jobRegistry` and `worker` into the container.
 */
export class QueueServiceProvider implements IServiceProvider {
  /**
   * @param container - The service container.
   */
  constructor (private readonly container: IContainer) {}

  /**
   * Register the queue services.
   */
  register (): Promiseable<void> {
    const config = this.container.make<IBlueprint>('blueprint').get<QueueConfig>('stone.queue', {})

    const manager = QueueManager.create(config.default ?? 'memory')
    manager.registerFactory('memory', () => MemoryQueue.create({ name: 'memory' }))
    for (const connection of config.connections ?? []) {
      this.registerConnection(manager, connection)
    }

    const registry = JobRegistry.create()
    for (const handler of config.handlers ?? []) {
      this.registerHandler(registry, handler)
    }

    QueueManager.setInstance(manager)
    JobRegistry.setInstance(registry)

    this.container
      .instanceIf(QueueManager, manager)
      .alias(QueueManager, ['queueManager'])
      .instanceIf(JobRegistry, registry)
      .alias(JobRegistry, ['jobRegistry'])
      .singletonIf('queue', () => manager.connection())
      .singletonIf(Worker, () => Worker.create(manager, registry, this.logger()))
      .alias(Worker, ['worker'])
  }

  /** The logger, when one is bound. */
  private logger (): ILogger | undefined {
    return this.container.has('logger') ? this.container.make<ILogger>('logger') : undefined
  }

  /**
   * Register one connection's lazy factory on the manager.
   *
   * @param manager - The queue manager.
   * @param connection - The connection configuration.
   * @throws {QueueError} When the connection names an unknown driver and gives no `factory`.
   */
  private registerConnection (manager: QueueManager, connection: ConnectionConfig): void {
    // A connection the application builds itself, declared where the others are. The container is
    // rebuilt for every event, so a factory registered on the manager during one event is gone for
    // the next.
    if (typeof connection.factory === 'function') {
      manager.registerFactory(connection.name, () => connection.factory?.(connection, this.container) as QueueConnection)
      return
    }

    const driver = connection.driver ?? 'memory'
    const factory = DRIVERS[driver]
    if (factory === undefined) {
      throw new QueueError(
        `Unknown queue driver "${driver}" for connection "${connection.name}". Ships with "memory" and ` +
        '"redis". To use another queue, declare the connection with a `factory` instead of a `driver`: ' +
        '`connections: [{ name: \'mine\', factory: () => myQueue }]`.'
      )
    }
    manager.registerFactory(connection.name, () => factory(connection, this.container))
  }

  /**
   * Register one handler meta-module into the registry, resolving classes/factories via the container.
   *
   * @param registry - The job registry.
   * @param meta - The handler meta-module.
   */
  private registerHandler (registry: JobRegistry, meta: JobHandlerMeta): void {
    const isResolvable = meta.isClass === true || meta.isFactory === true
    const handler = isResolvable ? this.container.make<JobHandlerType>(meta.module as any) : (meta.module as JobHandlerType)

    // Whole-class (or function/instance) handler: routes the named job to the action method.
    if (meta.name !== undefined) {
      registry.register(meta.name, handler, meta.action ?? 'handle')
    }

    // Per-method handlers declared with `@OnJob('...')` on the class.
    if (isResolvable) {
      for (const { key, action } of collectKeyHandlers(meta.module as ClassType, ON_JOB_KEY)) {
        registry.register(key, handler, action)
      }
    }
  }
}

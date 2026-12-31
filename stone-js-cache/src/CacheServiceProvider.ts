import { CacheManager } from './CacheManager'
import { CacheError } from './errors/CacheError'
import { MemoryCacheStore } from './drivers/MemoryCacheStore'
import { RedisCacheStore } from './drivers/RedisCacheStore'
import { IBlueprint, IContainer, IServiceProvider, Promiseable } from '@stone-js/core'
import { CacheConfig, CacheStore, CacheStoreConfig, CacheStoreFactory } from './declarations'

/**
 * Built-in store factories, keyed by driver name. `memory` needs nothing; `redis` imports `ioredis`
 * lazily as an optional peer dependency.
 */
const DRIVERS: Record<string, CacheStoreFactory> = {
  memory: (config) => MemoryCacheStore.create(config),
  redis: (config) => RedisCacheStore.create(config as any)
}

/**
 * Wires the cache into the container.
 *
 * From `stone.cache` it builds a {@link CacheManager}, registers a lazy factory per configured store
 * (plus a default `memory` store so it works zero-config), publishes the manager as the process-wide
 * default (so the method decorators can reach it), and binds the manager as `cacheManager` and the
 * default store as `cache`: `constructor ({ cache })` or `constructor ({ cacheManager })`.
 */
export class CacheServiceProvider implements IServiceProvider {
  /**
   * @param container - The service container.
   */
  constructor (private readonly container: IContainer) {}

  /**
   * Register the cache services.
   */
  register (): Promiseable<void> {
    const config = this.container.make<IBlueprint>('blueprint').get<CacheConfig>('stone.cache', {})

    // Built for this event, like everything else in the container. What has to outlive the event is
    // not the manager, which is a registry of factories: it is the cached values, and those belong
    // to the store the application chose.
    const manager = CacheManager.create(config.default ?? 'memory')

    // Always-available zero-config default.
    manager.registerFactory('memory', () => MemoryCacheStore.create({ name: 'memory' }))

    for (const store of config.stores ?? []) {
      this.registerStore(manager, store)
    }

    // Let the method decorators (@Cacheable/@CacheEvict/@CachePut) reach the manager.
    CacheManager.setInstance(manager)

    this.container
      .instanceIf(CacheManager, manager)
      .alias(CacheManager, ['cacheManager'])
      .singletonIf('cache', () => manager.store())
  }

  /**
   * Register one store's lazy factory on the manager.
   *
   * @param manager - The cache manager.
   * @param store - The store configuration.
   * @throws {CacheError} When the store names an unknown driver and gives no `factory`.
   */
  private registerStore (manager: CacheManager, store: CacheStoreConfig): void {
    // A store the application builds itself, declared where the others are. The container is rebuilt
    // for every event, so a factory registered on the manager during one event is gone for the next.
    if (typeof store.factory === 'function') {
      manager.registerFactory(store.name, () => store.factory?.(store, this.container) as CacheStore)
      return
    }

    const driver = store.driver ?? 'memory'
    const factory = DRIVERS[driver]
    if (factory === undefined) {
      throw new CacheError(
        `Unknown cache driver "${driver}" for store "${store.name}". Ships with "memory" and "redis". ` +
        'To use another store, declare it with a `factory` instead of a `driver`: ' +
        '`stores: [{ name: \'mine\', factory: () => myStore }]`.'
      )
    }
    manager.registerFactory(store.name, () => factory(store, this.container))
  }
}

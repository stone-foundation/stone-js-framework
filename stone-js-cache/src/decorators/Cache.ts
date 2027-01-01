import { cloneValue } from '@stone-js/config'
import { CacheStoreConfig } from '../declarations'
import { cacheBlueprint } from '../options/CacheBlueprint'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'

/**
 * Options for the `@Cache` decorator: a single store's configuration. Every field is optional: the
 * `driver` defaults to `memory`, which needs nothing.
 */
export interface CacheOptions extends Partial<CacheStoreConfig> {}

/**
 * Class decorator: enable caching with a single store, declaratively.
 *
 * `@Cache()` registers the {@link CacheServiceProvider} and nothing else: the cache works with its
 * zero-configuration defaults (an in-memory store), exactly as registering `cacheBlueprint` does.
 * `@Cache({ driver: 'redis', ... })` also sets that store as the default; without a `driver` the
 * store is a `memory` one. For multiple stores or richer setups, configure `stone.cache` via
 * `@Configuration()` (or the imperative `cacheBlueprint`) instead.
 *
 * @param options - The store configuration, when the default in-memory store is not what you want.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * import { Cache } from '@stone-js/cache'
 *
 * @Cache()
 * @StoneApp({ name: 'app' })
 * export class Application {}
 * ```
 */
export const Cache = <T extends ClassType = ClassType>(options?: CacheOptions): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(cacheBlueprint)

    if (options !== undefined) {
      const driver = options.driver ?? 'memory'
      const name = options.name ?? String(driver)

      blueprint.stone.cache.default = name
      blueprint.stone.cache.stores = [{ ...options, driver, name }]
    }

    addBlueprint(target, context, blueprint)
  })
}

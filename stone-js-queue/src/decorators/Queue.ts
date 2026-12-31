import { cloneValue } from '@stone-js/config'
import { ConnectionConfig } from '../declarations'
import { queueBlueprint } from '../options/QueueBlueprint'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'

/**
 * Options for the `@Queue` decorator: a single connection's configuration. Every field is optional:
 * the `driver` defaults to `memory`, which needs nothing.
 */
export interface QueueOptions extends Partial<ConnectionConfig> {}

/**
 * Class decorator: enable the queue with a single connection, declaratively.
 *
 * `@Queue()` registers the {@link QueueServiceProvider} and nothing else: the queue works with its
 * zero-configuration defaults (an in-memory connection), exactly as registering `queueBlueprint`
 * does. `@Queue({ driver: 'redis', ... })` also sets that connection as the default; without a
 * `driver` the connection is a `memory` one. For multiple connections or richer setups, configure
 * `stone.queue` via `@Configuration()` (or the imperative `queueBlueprint`) instead.
 *
 * @param options - The connection configuration, when the default in-memory one is not what you want.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * import { Queue } from '@stone-js/queue'
 *
 * @Queue({ driver: 'redis', url: 'redis://localhost:6379' })
 * @StoneApp({ name: 'app' })
 * export class Application {}
 * ```
 */
export const Queue = <T extends ClassType = ClassType>(options?: QueueOptions): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(queueBlueprint)

    if (options !== undefined) {
      const driver = options.driver ?? 'memory'
      const name = options.name ?? String(driver)

      blueprint.stone.queue.default = name
      blueprint.stone.queue.connections = [{ ...options, driver, name }]
    }

    addBlueprint(target, context, blueprint)
  })
}

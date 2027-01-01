import { cloneValue } from '@stone-js/config'
import { RealtimeConnectionOptions } from '../declarations'
import { realtimeBlueprint } from '../options/RealtimeBlueprint'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'

/**
 * Options for the `@Realtime` decorator: a single connection's configuration. Every field is
 * optional: the `driver` defaults to `memory`, which needs nothing.
 */
export interface RealtimeOptions extends Partial<RealtimeConnectionOptions> {
  /**
   * The WebSocket endpoint the isomorphic client connects to, for example `wss://api.example.com/ws`.
   * It becomes `stone.realtime.clientUrl`, and is kept out of the connection's own options.
   *
   * This is not where Redis is: `url`, like everywhere else in Stone.js, is the address of the backend
   * the connection talks to, so `@Realtime({ driver: 'redis', url: 'redis://...' })` points the `redis`
   * driver at that server (`options` and `client` do too).
   */
  clientUrl?: string
}

/**
 * Class decorator: enable realtime with a single connection, declaratively.
 *
 * `@Realtime()` registers the {@link RealtimeServiceProvider} and nothing else: realtime works with
 * its zero-configuration defaults (an in-memory connection), exactly as registering
 * `realtimeBlueprint` does. `@Realtime({ driver: 'redis', ... })` also sets that connection as the
 * default; without a `driver` the connection is a `memory` one. For multiple connections or richer
 * setups, configure `stone.realtime` via `@Configuration()` (or the imperative `realtimeBlueprint`)
 * instead.
 *
 * @param options - The connection configuration, when the default in-memory one is not what you want.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * import { Realtime } from '@stone-js/realtime'
 *
 * @Realtime({ driver: 'redis', options: { host: 'localhost', port: 6379 } })
 * @StoneApp({ name: 'app' })
 * export class Application {}
 * ```
 */
export const Realtime = <T extends ClassType = ClassType>(options?: RealtimeOptions): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(realtimeBlueprint)

    if (options !== undefined) {
      const { clientUrl, ...connection } = options
      const driver = connection.driver ?? 'memory'
      const name = connection.name ?? String(driver)

      blueprint.stone.realtime.default = name
      blueprint.stone.realtime.connections = [{ ...connection, driver, name }]
      if (clientUrl !== undefined) { blueprint.stone.realtime.clientUrl = clientUrl }
    }

    addBlueprint(target, context, blueprint)
  })
}

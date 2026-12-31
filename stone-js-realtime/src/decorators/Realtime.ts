import { cloneValue } from '@stone-js/config'
import { ConnectionOptions } from '../declarations'
import { realtimeBlueprint } from '../options/RealtimeBlueprint'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'

/**
 * Options for the `@Realtime` decorator: a single connection's configuration (`driver` required).
 */
export interface RealtimeOptions extends Partial<ConnectionOptions> {
  driver: ConnectionOptions['driver']
  /**
   * The WebSocket endpoint the isomorphic client connects to, for example `wss://api.example.com/ws`.
   * It becomes `stone.realtime.clientUrl`, and is kept out of the connection's own options.
   *
   * This is not where Redis is: to point the `redis` driver at a server, use `options` (`{ host, port }`)
   * or `client`, or configure `stone.realtime.connections` with a `url`.
   */
  clientUrl?: string
  /**
   * The same endpoint as `clientUrl`, under the name it had before. It still sets
   * `stone.realtime.url`, which the client reads when `clientUrl` is not set.
   *
   * It is a client URL, not a Redis URL: `@Realtime({ driver: 'redis', url: 'redis://...' })` does not
   * configure Redis.
   *
   * @deprecated Use `clientUrl`, which says which URL it is.
   */
  url?: string
}

/**
 * Class decorator: enable realtime with a single connection, declaratively.
 *
 * `@Realtime({ driver: 'memory' })` registers the {@link RealtimeServiceProvider} and sets that
 * connection as the default. For multiple connections or richer setups, configure `stone.realtime`
 * via `@Configuration()` (or the imperative `realtimeBlueprint`) instead.
 *
 * @param options - The connection configuration (driver required).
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
export const Realtime = <T extends ClassType = ClassType>(options: RealtimeOptions): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(realtimeBlueprint)
    const name = options.name ?? String(options.driver)
    const { url, clientUrl, ...connection } = options

    blueprint.stone.realtime.default = name
    blueprint.stone.realtime.connections = [{ ...connection, name }]
    if (url !== undefined) { blueprint.stone.realtime.url = url }
    if (clientUrl !== undefined) { blueprint.stone.realtime.clientUrl = clientUrl }

    addBlueprint(target, context, blueprint)
  })
}

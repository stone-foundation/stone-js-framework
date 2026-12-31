import { Container } from '@stone-js/service-container'
import { CacheManager } from '../../src/CacheManager'

/**
 * An instance of a class called `name`, built by a container, the way a service is.
 *
 * The method decorators reach the cache through the container that built their service, so a test
 * that calls a decorated method with a stand-in `this` would test nothing. The container holds
 * `manager` when there is one, and nothing when the cache module is not enabled.
 *
 * @param manager - The manager the event has, or `undefined` for an event without the cache module.
 * @param name - The name of the class (the default cache key starts with it).
 * @returns The instance.
 */
export function owned (manager: CacheManager | undefined, name: string = 'Svc'): object {
  const Service = { [name]: class {} }[name]
  const container = Container.create()

  if (manager !== undefined) { container.instance(CacheManager, manager) }

  container.autoBinding(Service)
  return container.make<object>(Service)
}

import { ReactRuntime } from '../ReactRuntime'
import { containerOf, methodDecoratorLegacyWrapper } from '@stone-js/core'

/**
 * Decorator to create a snapshot of the current data.
 *
 * The snapshot is the one of the event the service was built for: the decorator asks the container
 * that built the service, so two events running at the same moment never share one. A service that no
 * container built, or an application without the React runtime, has no snapshot to write to: the
 * method then simply runs.
 *
 * @param name - The name of the snapshot.
 * @returns A method decorator.
 *
 * @example
 * ```typescript
 * import { Service } from '@stone-js/core';
 * import { Snapshot } from '@stone-js/use-react';
 *
 * @Service({ alias: 'userService' })
 * class UserService {
 *   @Snapshot()
 *   showProfile() {
 *     return { name: 'John Doe' };
 *   }
 * }
 * ```
 */
export const Snapshot = <T extends Function = Function>(name?: string): MethodDecorator => {
  return methodDecoratorLegacyWrapper<T>(<TFunction>(target: T, context: ClassMethodDecoratorContext<T>): TFunction => {
    return async function (this: T, ...args: any[]): Promise<any> {
      const run = (): unknown => (target as Function).apply(this, args)
      const container = containerOf(this)

      if (container?.bound(ReactRuntime) !== true) { return run() }

      const key = name ?? `${String(Object.getPrototypeOf(this).constructor.name)}.${String(context.name)}`
      return await container.make<ReactRuntime>(ReactRuntime).snapshot(key, run)
    } as TFunction
  })
}

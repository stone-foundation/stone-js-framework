import { NODE_CONSOLE_PLATFORM } from '../constants'
import { RouterEventHandler } from '../RouterEventHandler'
import { KeyRoutingError } from '../errors/KeyRoutingError'
import { KeyRoutingEventHandler } from '../KeyRoutingEventHandler'
import { CompositeRoutingEventHandler } from '../CompositeRoutingEventHandler'
import { BlueprintContext, IBlueprint, ClassType, MetaMiddleware, NextMiddleware } from '@stone-js/core'

/**
 * Whether a class is the module of the blueprint's kernel event handler.
 *
 * @param blueprint - The blueprint.
 * @param handler - The event handler class.
 * @returns `true` when it is the kernel event handler.
 */
const isKernelEventHandler = (blueprint: IBlueprint, handler: unknown): boolean => {
  return blueprint.get<{ module?: unknown } | undefined>('stone.kernel.eventHandler')?.module === handler
}

/**
 * Blueprint middleware: make the light key-router the kernel event handler, or the composite of the
 * key router and the path router when `@Routing()` is enabled too.
 *
 * Mirrors `SetRouterEventHandlerMiddleware`. Both claim `stone.kernel.eventHandler`, and which of the
 * two runs first depends on the order the two blueprints were registered in, which is not the
 * application's to know. So this one settles the outcome after the whole chain has run, when both
 * have spoken: an application that enabled both gets the {@link CompositeRoutingEventHandler},
 * whatever the order. In console mode it settles nothing: the console router claims the slot after
 * the chain and wins, as it does against every other event handler.
 *
 * An application that enabled only one of the two is untouched by all of this.
 *
 * @param context - The blueprint context.
 * @param next - The next pipeline function.
 * @returns The updated blueprint.
 * @throws {KeyRoutingError} When an HTTP adapter's configuration is present and the path router is not
 * enabled: `@KeyRouting()` would answer no HTTP request.
 */
export const SetKeyRoutingEventHandlerMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const { blueprint } = context

  // The path router may have claimed the handler before this middleware ran.
  const routerWentFirst = isKernelEventHandler(blueprint, RouterEventHandler)

  blueprint.set('stone.kernel.eventHandler', { module: KeyRoutingEventHandler, isClass: true })

  const result = await next(context)

  // The console router claims the handler after the chain, in console mode, and owns it: nothing to settle.
  if (blueprint.get<string>('stone.adapter.platform') === NODE_CONSOLE_PLATFORM) { return result }

  if (routerWentFirst || isKernelEventHandler(blueprint, RouterEventHandler)) {
    blueprint.set('stone.kernel.eventHandler', { module: CompositeRoutingEventHandler, isClass: true })
  } else if (blueprint.get('stone.router') !== undefined) {
    // `stone.router` is also where an HTTP adapter puts the router options of its own, so it is there
    // with no `@Routing()` at all: keyed events would be routed and every HTTP request dropped.
    throw new KeyRoutingError(
      '`@KeyRouting()` is enabled next to an HTTP adapter but without `@Routing()`, so no HTTP request would be routed. ' +
      'Add `@Routing()` to serve HTTP routes and key routes together, or remove the HTTP adapter.'
    )
  }

  return result
}

/**
 * Light-router blueprint middleware pipes, ordered by priority (higher runs first).
 */
export const metaKeyRoutingBlueprintMiddleware: Array<MetaMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>> = [
  { module: SetKeyRoutingEventHandlerMiddleware, priority: 5 }
]

import { RouteOptions } from '../Route'
import { RouteDefinition, RouterOptions } from '../declarations'
import { RouteMapper } from '../RouteMapper'
import { RouteCollection } from '../RouteCollection'
import { AdapterHookListenerContext, SetupError } from '@stone-js/core'

/**
 * Startup check: refuses an application that declares the same route twice.
 *
 * The router is built from the blueprint's definitions, and it is built for each event, when the
 * first thing an event needs is the router. A duplicate (same method, same path) is found while the
 * router is built, so nothing was said when the application started, and then every event failed,
 * the routes declared once and the health check included, with the cause wrapped in a container
 * error that nothing printed. A duplicate is known from the definitions alone, so it is refused
 * here, once, when the application starts, with both declarations named.
 *
 * What a duplicate is, is not decided here: the routes are listed by the mapper the router uses and
 * compared by the rule of the collection it builds, so what this refuses is exactly what the router
 * would have refused. A route declared once for a method and once for another, or for two paths, is
 * not one.
 *
 * Nothing is said when the application has a configuration marked `live`: it rewrites the blueprint
 * for each event, so the definitions known at startup are not the ones the router will be built
 * from.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming both declarations of every route that is declared twice.
 * @throws {RouterError} When a definition is not a valid route, as the router would have thrown it.
 */
export function refuseDuplicateRoutes ({ blueprint }: AdapterHookListenerContext): void {
  if (blueprint.get<unknown[]>('stone.liveConfigurations', []).length > 0) { return }

  const definitions = blueprint.get<RouteDefinition[]>('stone.router.definitions', [])

  if (definitions.length === 0) { return }

  // The same options the router is built with, and there are definitions, so the bucket is there.
  const options = blueprint.get<RouterOptions>('stone.router') as RouterOptions
  const held = new Map<string, RouteOptions>()
  const duplicates: string[] = []

  for (const route of RouteMapper.create(options).listRouteOptions(definitions)) {
    const key = RouteCollection.keyOf(route)
    const existing = held.get(key)

    if (existing !== undefined && RouteCollection.isDuplicate(existing, route)) {
      duplicates.push(RouteCollection.duplicateMessage(key, existing, route))
    } else {
      held.set(key, route)
    }
  }

  if (duplicates.length > 0) { throw new SetupError(duplicates.join('\n')) }
}

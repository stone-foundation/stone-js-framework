import { NODE_CONSOLE_PLATFORM } from '../constants'
import { RouterEventHandler } from '../RouterEventHandler'
import { GROUP_KEY, MATCH_KEY } from '../decorators/constants'
import { RouterCommand, routerCommandOptions } from '../commands/RouterCommand'
import { EventHandlerClass, GuardedRouteOption, IIncomingEvent, RouteDefinition } from '../declarations'
import { BlueprintContext, IBlueprint, ClassType, SetupError, hasMetadata, getMetadata, MetaMiddleware, NextMiddleware } from '@stone-js/core'

/**
 * Middleware to process and register route definitions from modules.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next pipeline function to continue processing.
 * @returns The updated blueprint or a promise resolving to it.
 *
 * @example
 * ```typescript
 * RouteDefinitionsMiddleware(context, next)
 * ```
 */
export async function RouteDefinitionsMiddleware<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> (
  context: BlueprintContext<IBlueprint, EventHandlerClass<IncomingEventType, OutgoingResponseType>>,
  next: NextMiddleware<BlueprintContext<IBlueprint, EventHandlerClass<IncomingEventType, OutgoingResponseType>>, IBlueprint>
): Promise<IBlueprint> {
  context
    .modules
    .filter(module => hasMetadata(module, GROUP_KEY))
    .forEach(module => {
      const children = getMetadata<ClassType, Array<RouteDefinition<IncomingEventType, OutgoingResponseType>>>(module, MATCH_KEY, [])
      const parent = getMetadata<ClassType, RouteDefinition<IncomingEventType, OutgoingResponseType>>(module, GROUP_KEY, { path: '/' })
      parent.children = children
      parent.handler = { ...parent.handler, module }
      context.blueprint.add('stone.router.definitions', [parent])
    })

  return await next(context)
}

/**
 * One thing a route declares that no enabled module enforces.
 */
interface UnenforcedDeclaration {
  /** The route, as an operator reads it: `POST /tasks`. */
  route: string
  /** The route option that names it. */
  option: string
  /** Where the declaration is made: the route option itself, or the decorator of its handler. */
  via: 'option' | 'decorator'
  /** The module that reads it. */
  entry: GuardedRouteOption
}

/**
 * The handler a route ends up with once its groups are merged in, as the route mapper merges them:
 * object handlers combine, the child's wins when either side is a function.
 *
 * @param parent - The handler of the enclosing group, if any.
 * @param child - The handler the definition declares, if any.
 * @returns The handler the route is dispatched to.
 */
function mergeHandlers (parent: unknown, child: unknown): unknown {
  if (child === undefined) { return parent }
  if (typeof parent === 'object' && parent !== null && typeof child === 'object' && child !== null) {
    return { ...parent, ...child }
  }
  return child
}

/**
 * Whether the handler a route is dispatched to carries the decorator that says what an option says.
 *
 * Read the way the module's own route middleware reads it: by the module's metadata key, for the
 * action the route dispatches to.
 *
 * @param handler - The handler the route is dispatched to.
 * @param key - The metadata key the module's decorator records, if it has one.
 * @returns `true` when the handler's action is decorated.
 */
function isDecorated (handler: unknown, key: string | undefined): boolean {
  const { module, action } = (typeof handler === 'object' && handler !== null ? handler : {}) as { module?: unknown, action?: string | symbol }

  if (key === undefined || typeof module !== 'function' || !hasMetadata(module as ClassType, key)) { return false }

  const declarations = getMetadata<ClassType, Array<{ action?: string | symbol }>>(module as ClassType, key, [])

  return action === undefined ? declarations.length > 0 : declarations.some((declaration) => declaration.action === action)
}

/**
 * The route as an operator reads it: its methods and its full path, or its path and `(group)` when it
 * only holds other routes.
 *
 * @param definition - The route definition.
 * @param ancestors - The paths of the groups it is declared in, outermost first.
 * @param isGroup - Whether the definition holds other routes.
 * @returns The label.
 */
function describeRoute (definition: RouteDefinition, ancestors: string[], isGroup: boolean): string {
  const own = [definition.path].flat().filter((path) => typeof path === 'string' && path.length > 0).join(' | ')
  const path = `/${[...ancestors, own].join('/')}`.replace(/\/{2,}/g, '/')

  if (isGroup) { return `${path} (group)` }

  const methods = [...new Set([definition.method, definition.methods].flat().filter((method) => typeof method === 'string'))]

  // A route that names no method answers GET, as the route mapper reads it.
  return `${methods.length === 0 ? 'GET' : methods.join(', ')} ${path}`
}

/**
 * Everything the definitions declare that no enabled module enforces.
 *
 * Only what a route declares itself is reported, once, where it is declared: a group that declares an
 * option is reported as the group, not again for each of its routes, whatever they inherit.
 *
 * @param definitions - The route definitions, groups included.
 * @param guarded - The options a module reads.
 * @param enforced - The options an enabled module, or the application, enforces.
 * @param ancestors - The paths of the groups above these definitions.
 * @param inherited - The handler of the group above these definitions.
 * @returns What no enabled module enforces.
 */
function findUnenforced (
  definitions: RouteDefinition[],
  guarded: Record<string, GuardedRouteOption>,
  enforced: Set<string>,
  ancestors: string[] = [],
  inherited?: unknown
): UnenforcedDeclaration[] {
  return definitions.flatMap((definition) => {
    if (typeof definition !== 'object' || definition === null) { return [] }

    const children = Array.isArray(definition.children) ? definition.children : []
    const isGroup = children.length > 0
    const handler = mergeHandlers(inherited, definition.handler)
    const route = describeRoute(definition, ancestors, isGroup)

    const found = Object
      .entries(guarded)
      .filter(([option]) => !enforced.has(option))
      .flatMap(([option, entry]): UnenforcedDeclaration[] => {
        if (definition[option] !== undefined) { return [{ route, option, entry, via: 'option' }] }
        return !isGroup && isDecorated(handler, entry.metadataKey) ? [{ route, option, entry, via: 'decorator' }] : []
      })

    return isGroup
      ? [...found, ...findUnenforced(children, guarded, enforced, [...ancestors, [definition.path].flat().join(' | ')], handler)]
      : found
  })
}

/**
 * Middleware that refuses to start an application whose routes declare what nothing enforces.
 *
 * A route declares `auth`, `authz`, `validation`, `rateLimit` or `resource`, or its handler carries
 * `@Protect`, `@Can`, `@Validate`, `@Throttle` or `@Returns`, and a route middleware of the module
 * that owns the declaration reads it. That middleware only exists once the module is enabled. Without
 * it the declaration was ignored without a word: the application started and the route answered
 * anybody, unthrottled, with the whole model. Failing here, once, before any event, is the only
 * answer that cannot be missed, and unlike a 401 at request time it does not read as a client's mistake.
 *
 * The router imports none of those modules. It carries a table of data (`stone.router.guardedOptions`)
 * and each enabled module claims its own options in its blueprint (`stone.router.enforcedOptions`),
 * the way a module declares an option composable. An option that is not in the table is the
 * application's own, and is never checked.
 *
 * It does its work once everything below it has run, so a route a later middleware adds (a module's
 * own endpoint) is checked as well as the routes the application declared.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next pipeline function to continue processing.
 * @returns The blueprint.
 * @throws {SetupError} When a route declares something no enabled module enforces.
 */
export async function GuardedRouteOptionsMiddleware (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> {
  const blueprint = await next(context)

  const guarded = blueprint.get<Record<string, GuardedRouteOption>>('stone.router.guardedOptions', {})
  const enforced = new Set(blueprint.get<string[]>('stone.router.enforcedOptions', []))
  const unenforced = findUnenforced(blueprint.get<RouteDefinition[]>('stone.router.definitions', []), guarded, enforced)

  if (unenforced.length > 0) {
    throw new SetupError(
      'Some routes declare what no enabled module enforces, so the declaration would be ignored and the ' +
      'route would run without it:\n' +
      unenforced.map(({ route, option, entry, via }) => {
        const what = via === 'option' ? `declares \`${option}\`` : `carries ${String(entry.decorator)}`
        return `  - ${route} ${what}, which ${entry.package} reads. Enable ${entry.package} with ${entry.activate}.`
      }).join('\n') +
      '\nEnable the module, or remove the declaration. If something else enforces an option (a middleware of your own, ' +
      'a gateway in front of the application), say so: ' +
      '`blueprint.add(\'stone.router.enforcedOptions\', [\'auth\'])`.'
    )
  }

  return blueprint
}

/**
 * Middleware to set the router as the main event handler for the application.
 *
 * This middleware takes precedence over all other event handlers middleware
 * expect the console event handler middleware when in console mode.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * SetRouterEventHandlerMiddleware({ modules, blueprint }, next);
 * ```
 */
export async function SetRouterEventHandlerMiddleware (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> {
  context.blueprint.set('stone.kernel.eventHandler', { module: RouterEventHandler, isClass: true })

  return await next(context)
}

/**
 * Middleware to set router commands for Node CLI adapters.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next pipeline function to continue processing.
 * @returns The updated blueprint or a promise resolving to it.
 *
 * @example
 * ```typescript
 * SetRouterCommandsMiddleware(context, next)
 * ```
 */
export const SetRouterCommandsMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  if (context.blueprint.get<string>('stone.adapter.platform') === NODE_CONSOLE_PLATFORM) {
    context.blueprint.add('stone.adapter.commands', [{ options: routerCommandOptions, isClass: true, module: RouterCommand }])
  }

  return await next(context)
}

/**
 * Configuration for route processing middleware.
 *
 * This array defines a list of middleware pipes, each with a `pipe` function and a `priority`.
 * These pipes are executed in the order of their priority values, with lower values running first.
 *
 * @example
 * ```typescript
 * const middlewares = routeConfigMiddleware;
 * middlewares.forEach(({ pipe, priority }) => {
 *   // Execute each middleware in order of priority
 * });
 * ```
 */
export const metaRouterBlueprintMiddleware: Array<MetaMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>> = [
  // Wraps the others (lower runs first) and works after them: every route is known by then, the
  // routes a module adds in its own blueprint middleware (priority 5) included.
  { module: GuardedRouteOptionsMiddleware, priority: 1 },
  { module: RouteDefinitionsMiddleware, priority: 3 },
  { module: SetRouterCommandsMiddleware, priority: 5 },
  { module: SetRouterEventHandlerMiddleware, priority: 5 }
]

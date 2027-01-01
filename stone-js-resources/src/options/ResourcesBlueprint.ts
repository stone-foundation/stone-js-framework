import { IResource } from '../declarations'
import { RETURNS_KEY } from '../decorators/constants'
import { ContractChecker } from '../ContractChecker'
import { AdapterHookListenerContext, AppConfig, ClassType, MetaService, SetupError, StoneBlueprint, hasMetadata } from '@stone-js/core'
import { refuseUnregisteredResources } from '../hooks/refuseUnregisteredResources'
import { MetaResourceRouteMiddleware } from '../middleware/ResourceRouteMiddleware'

/**
 * Resources configuration bucket (`stone.resources`).
 */
/**
 * The envelope an application wraps its payloads in.
 */
export interface ResourceEnvelopeConfig {
  /** The key, or keys, that hold the payload to shape. */
  payload: string | string[]
}

export interface ResourcesConfig {
  /**
   * The query parameters a caller uses to ask for a shape.
   *
   * Configuration rather than convention: an API that already answers `?only=` keeps its vocabulary
   * instead of gaining a second one. Defaults: `fields`, `include`, `view`.
   */
  params?: { fields?: string, include?: string, fragment?: string }

  /**
   * What to do when a projection breaks the contract its resource publishes.
   *
   * `throw` (the default) refuses to answer, because a caller cannot detect a broken contract and a
   * consumer generated from it breaks on the field that is missing. `warn` chooses availability over
   * integrity, explicitly, and puts the breach in the log: the answer carries what the schema
   * declares of the data (the fields it does not name are left out, as always, and so is any value
   * that broke the contract). It never publishes the model as it is. A schema that does not say
   * which fields it exposes (a union, a record) leaves nothing to answer with, and is refused as
   * under `throw`.
   *
   * Either way, a response the handler marked as an error (a status of 400 or more) is not a
   * projection: it goes out as the handler wrote it.
   */
  onViolation?: 'throw' | 'warn'

  /**
   * Named resources a route can refer to by name, instead of importing them at the route.
   *
   * ```ts
   * blueprint.set('stone.resources.registry', { user: userResource })
   * // then, on the route: { resource: 'user' }
   * ```
   *
   * Naming a resource that is not registered stops the application at startup, naming the route, the
   * name and the names that exist, rather than returning the model unshaped: an unshaped model is
   * exactly what a resource exists to prevent. The request-time check stays as a backstop for the
   * applications that register names while they run (live configurations).
   */
  registry?: Record<string, IResource<any, any>>

  /**
   * The envelope this application wraps its payloads in, if it wraps them at all.
   *
   * A handler answering a page returns something like `{ items: [...], meta: { total } }`, and `items`
   * and `meta` are not fields of a model: shaping that object would publish the wrapper as if it were
   * the thing. Naming the word once is enough, and everything around the payload is left as it was,
   * counts and cursors included.
   *
   * ```ts
   * blueprint.set('stone.resources.envelope', { payload: 'items' })
   * ```
   *
   * Undeclared by default, because guessing which key holds the payload would quietly mangle a model
   * that happens to have one by that name.
   */
  envelope?: ResourceEnvelopeConfig
}

/**
 * Application config augmented with the resources bucket.
 */
export interface ResourcesAppConfig extends Partial<AppConfig> {
  resources: ResourcesConfig
}

/**
 * Blueprint for the resources module.
 */
export interface ResourcesBlueprint extends StoneBlueprint {
  stone: ResourcesAppConfig
}

/**
 * Startup check: refuses an application whose one handler carries `@Returns` while no router runs.
 *
 * `@Returns` is read by a route middleware, and a route middleware only runs when a router dispatches
 * to the handler. In an application with no router (one handler) the declaration was recorded and
 * read by nobody: the application started, and the whole model, hidden fields included, would leave. Whether a router
 * is in play is known from the blueprint alone: the router makes itself the event handler, so a
 * handler that still carries the declaration is one nothing dispatches to by route. Failing here,
 * once, before any event, is the answer that cannot be missed.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming the handler and what to enable.
 */
function refuseReturnsWithoutRouter ({ blueprint }: AdapterHookListenerContext): void {
  const { module } = blueprint.get<{ module?: unknown }>('stone.kernel.eventHandler', {})

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, RETURNS_KEY)) { return }

  const name = module.name === '' ? 'The application handler' : module.name

  throw new SetupError(
    `${name} carries \`@Returns\`, but this application has no router. \`@Returns\` is read by a route ` +
    'middleware, and without a router nothing dispatches to the handler by route, so the declaration ' +
    'would be ignored and the whole model, hidden fields included, would leave.\n' +
    'Enable the router with `@Routing()` or `routerBlueprint`, or remove the declaration.'
  )
}

/**
 * Opt-in blueprint: register it to shape what routes return.
 *
 * It contributes the route middleware that applies whatever a route declared under `resource`.
 * `stone.router.middleware` is an array, so this merges with the rest of the app. The middleware is
 * a no-op on routes that declare nothing.
 *
 * @example
 * ```typescript
 * import { resourcesBlueprint } from '@stone-js/resources'
 *
 * export const Application = defineStoneApp({ name: 'my-app' }, [resourcesBlueprint])
 * ```
 */
/**
 * The reader every resource holds its contract against, as a service.
 *
 * Bound so a resource's constructor can simply ask for it. A dependency read off the container that
 * nothing ever bound is not optional, it is a crash, which is what made every container-resolved
 * resource fail on a service nobody was told to register. The fix is the registration, not a
 * conditional read.
 */
export const MetaContractChecker: MetaService = {
  module: ContractChecker,
  isClass: true,
  singleton: true,
  alias: 'contractChecker'
}

export const resourcesBlueprint: ResourcesBlueprint = {
  stone: {
    resources: {},
    lifecycleHooks: { onStart: [refuseReturnsWithoutRouter, refuseUnregisteredResources] },
    services: [MetaContractChecker],
    router: {
      middleware: [
        MetaResourceRouteMiddleware
      ],
      // Enabling the module is what makes `resource` (and `@Returns`) shape what leaves: without this
      // claim the router refuses to start an application whose route declares one, instead of
      // returning the whole model.
      enforcedOptions: ['resource']
    }
  }
}

import { AuthzOptions } from '../declarations'
import { CAN_KEY } from '../decorators/constants'
import { AdapterHookListenerContext, AppConfig, ClassType, SetupError, StoneBlueprint, hasMetadata } from '@stone-js/core'
import { AuthzServiceProvider } from '../AuthzServiceProvider'
import { AbilityMiddleware, MetaAbilityMiddleware } from '../middleware/AbilityMiddleware'
import { MetaCanRouteMiddleware } from '../middleware/CanRouteMiddleware'

/**
 * Authorization configuration bucket (`stone.authz`).
 */
export interface AuthzConfig extends AuthzOptions {}

/**
 * Application config augmented with the authz bucket.
 */
export interface AuthzAppConfig extends Partial<AppConfig> {
  authz: AuthzConfig
}

/**
 * Blueprint for the authz module.
 */
export interface AuthzBlueprint extends StoneBlueprint {
  stone: AuthzAppConfig
}

/**
 * Startup check: refuses an application whose one handler carries `@Can` while no router runs.
 *
 * `@Can` is read by a route middleware, and a route middleware only runs when a router dispatches
 * to the handler. In an application with no router (one handler) the declaration was recorded and
 * read by nobody: the application started, and a caller the ability denies would reach the handler. Whether a router
 * is in play is known from the blueprint alone: the router makes itself the event handler, so a
 * handler that still carries the declaration is one nothing dispatches to by route. Failing here,
 * once, before any event, is the answer that cannot be missed.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming the handler and what to enable.
 */
function refuseCanWithoutRouter ({ blueprint }: AdapterHookListenerContext): void {
  const { module } = blueprint.get<{ module?: unknown }>('stone.kernel.eventHandler', {})

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, CAN_KEY)) { return }

  const name = module.name === '' ? 'The application handler' : module.name

  throw new SetupError(
    `${name} carries \`@Can\`, but this application has no router. \`@Can\` is read by a route ` +
    'middleware, and without a router nothing dispatches to the handler by route, so the declaration ' +
    'would be ignored and a caller the ability denies would reach the handler.\n' +
    'Enable the router with `@Routing()` or `routerBlueprint`, or remove the declaration.'
  )
}

/**
 * Opt-in blueprint: import and register it to enable authorization.
 *
 * It contributes the authz service provider and a kernel middleware that builds the current
 * principal's ability and attaches it to every request, after `@stone-js/auth` has authenticated the
 * request whichever of the two modules the application enabled first. Both `stone.providers` and
 * `stone.kernel.middleware` are arrays, so this merges with the rest of the app. Configure
 * `stone.authz.resolveAbility` to build abilities from your users; guard routes with
 * `authorize(action, subject)`.
 */
export const authzBlueprint: AuthzBlueprint = {
  stone: {
    authz: {},
    // Once, when the application starts: whether `@Can` can be read is known from the blueprint.
    lifecycleHooks: {
      onStart: [refuseCanWithoutRouter]
    },
    providers: [
      AuthzServiceProvider
    ],
    kernel: {
      middleware: [
        // Its priority, which keeps it after authentication, is declared with the middleware.
        { ...MetaAbilityMiddleware, module: AbilityMiddleware }
      ]
    },
    router: {
      middleware: [
        MetaCanRouteMiddleware
      ],
      // A policy is a gate, and a gate on a group must hold for every child on top of the child's
      // own. Declaring the key composable is how the router learns that without ever naming authz.
      composableProps: ['authz'],
      // Enabling the module is what makes `authz` (and `@Can`) a rule that holds: without this claim
      // the router refuses to start an application whose route declares it, instead of serving the
      // route as if it declared nothing.
      enforcedOptions: ['authz']
    }
  }
}

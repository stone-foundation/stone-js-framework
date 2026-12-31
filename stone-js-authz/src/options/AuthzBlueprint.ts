import { AuthzOptions } from '../declarations'
import { AppConfig, StoneBlueprint } from '@stone-js/core'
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

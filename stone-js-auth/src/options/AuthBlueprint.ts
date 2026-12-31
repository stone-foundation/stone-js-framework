import { AuthOptions } from '../declarations'
import { AppConfig, StoneBlueprint } from '@stone-js/core'
import { AuthServiceProvider } from '../AuthServiceProvider'
import { AuthenticateMiddleware } from '../middleware/AuthenticateMiddleware'
import { MetaProtectRouteMiddleware } from '../middleware/ProtectRouteMiddleware'

/**
 * Authentication configuration bucket (`stone.auth`).
 */
export interface AuthConfig extends AuthOptions {}

/**
 * Application config augmented with the auth bucket.
 */
export interface AuthAppConfig extends Partial<AppConfig> {
  auth: AuthConfig
}

/**
 * Blueprint for the auth module.
 */
export interface AuthBlueprint extends StoneBlueprint {
  stone: AuthAppConfig
}

/**
 * Opt-in blueprint: import and register it to enable authentication.
 *
 * It contributes the auth service provider and a kernel middleware that authenticates every
 * request from its Bearer token (populating `event.getUser()` when present). Both `stone.providers`
 * and `stone.kernel.middleware` are arrays, so this merges with the rest of the app. Configure
 * keys/issuer/audience under `stone.auth`; enforce access per route with `requireAuth()` /
 * `requireScopes()`.
 */
export const authBlueprint: AuthBlueprint = {
  stone: {
    auth: {},
    providers: [
      AuthServiceProvider
    ],
    kernel: {
      middleware: [
        { module: AuthenticateMiddleware, isClass: true }
      ]
    },
    router: {
      middleware: [
        MetaProtectRouteMiddleware
      ],
      // A requirement is a gate, and a gate on a group must hold for every route inside it on top of
      // the route's own: a route that says `auth: true` cannot turn the group's `admin` into "any
      // signed-in caller", and the scopes a route names are added to the group's. Declaring the key
      // composable is how the router learns that without ever naming this module.
      composableProps: ['auth'],
      // Enabling the module is what makes `auth` (and `@Protect`) a requirement that holds. The router
      // names the option in `stone.router.guardedOptions` and refuses to start an application whose
      // route declares it while nothing claims it here, so a declared requirement is never ignored.
      enforcedOptions: ['auth']
    }
  }
}

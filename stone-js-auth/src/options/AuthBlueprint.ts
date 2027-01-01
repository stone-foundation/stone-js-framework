import { AuthOptions } from '../declarations'
import { PROTECT_KEY } from '../decorators/constants'
import { AdapterHookListenerContext, AppConfig, ClassType, SetupError, StoneBlueprint, hasMetadata } from '@stone-js/core'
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
 * Startup check: refuses an application whose one handler carries `@Protect` while no router runs.
 *
 * `@Protect` is read by a route middleware, and a route middleware only runs when a router dispatches
 * to the handler. In an application with no router (one handler) the declaration was recorded and
 * read by nobody: the application started, and every caller would reach the handler. Whether a router
 * is in play is known from the blueprint alone: the router makes itself the event handler, so a
 * handler that still carries the declaration is one nothing dispatches to by route. Failing here,
 * once, before any event, is the answer that cannot be missed.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming the handler and what to enable.
 */
function refuseProtectWithoutRouter ({ blueprint }: AdapterHookListenerContext): void {
  const { module } = blueprint.get<{ module?: unknown }>('stone.kernel.eventHandler', {})

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, PROTECT_KEY)) { return }

  const name = module.name === '' ? 'The application handler' : module.name

  throw new SetupError(
    `${name} carries \`@Protect\`, but this application has no router. \`@Protect\` is read by a route ` +
    'middleware, and without a router nothing dispatches to the handler by route, so the declaration ' +
    'would be ignored and every caller would reach the handler.\n' +
    'Enable the router with `@Routing()` or `routerBlueprint`, or remove the declaration.'
  )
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
    // Once, when the application starts: whether `@Protect` can be read is known from the blueprint.
    lifecycleHooks: {
      onStart: [refuseProtectWithoutRouter]
    },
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

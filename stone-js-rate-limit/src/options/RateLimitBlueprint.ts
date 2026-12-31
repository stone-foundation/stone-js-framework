import { RateLimitConfig } from '../declarations'
import { THROTTLE_KEY } from '../decorators/constants'
import { AdapterHookListenerContext, AppConfig, ClassType, SetupError, StoneBlueprint, hasMetadata } from '@stone-js/core'
import { RateLimitServiceProvider } from '../RateLimitServiceProvider'
import { MetaThrottleRouteMiddleware } from '../middleware/ThrottleRouteMiddleware'

/** Application config augmented with the rate-limit bucket. */
export interface RateLimitAppConfig extends Partial<AppConfig> {
  rateLimit: RateLimitConfig
}

/** Blueprint for the rate-limit module. */
export interface RateLimitBlueprint extends StoneBlueprint {
  stone: RateLimitAppConfig
}

/**
 * Startup check: refuses an application whose one handler carries `@Throttle` while no router runs.
 *
 * `@Throttle` is read by a route middleware, and a route middleware only runs when a router dispatches
 * to the handler. In an application with no router (one handler) the declaration was recorded and
 * read by nobody: the application started, and the handler would run unthrottled. Whether a router
 * is in play is known from the blueprint alone: the router makes itself the event handler, so a
 * handler that still carries the declaration is one nothing dispatches to by route. Failing here,
 * once, before any event, is the answer that cannot be missed.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming the handler and what to enable.
 */
function refuseThrottleWithoutRouter ({ blueprint }: AdapterHookListenerContext): void {
  const { module } = blueprint.get<{ module?: unknown }>('stone.kernel.eventHandler', {})

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, THROTTLE_KEY)) { return }

  const name = module.name === '' ? 'The application handler' : module.name

  throw new SetupError(
    `${name} carries \`@Throttle\`, but this application has no router. \`@Throttle\` is read by a route ` +
    'middleware, and without a router nothing dispatches to the handler by route, so the declaration ' +
    'would be ignored and the handler would run unthrottled.\n' +
    'Enable the router with `@Routing()` or `routerBlueprint`, or remove the declaration.'
  )
}

/**
 * Opt-in blueprint: register it to enable rate limiting.
 *
 * It contributes the provider that builds the limiters and the route middleware that enforces what a
 * route declared. `rateLimit` is declared composable, so a budget on a group holds for every child on
 * top of the child's own: a platform-wide ceiling and a per-route limit are two different promises,
 * and both should be kept.
 */
export const rateLimitBlueprint: RateLimitBlueprint = {
  stone: {
    rateLimit: {},
    // Once, when the application starts: whether `@Throttle` can be read is known from the blueprint.
    lifecycleHooks: {
      onStart: [refuseThrottleWithoutRouter]
    },
    providers: [
      RateLimitServiceProvider
    ],
    router: {
      middleware: [
        MetaThrottleRouteMiddleware
      ],
      composableProps: ['rateLimit'],
      // Enabling the module is what makes `rateLimit` (and `@Throttle`) a budget that holds: without
      // this claim the router refuses to start an application whose route declares one, instead of
      // serving the route unthrottled.
      enforcedOptions: ['rateLimit']
    }
  }
}

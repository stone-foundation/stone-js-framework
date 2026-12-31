import { ValidationOptions } from '../declarations'
import { VALIDATE_KEY } from '../decorators/constants'
import { AdapterHookListenerContext, AppConfig, ClassType, SetupError, StoneBlueprint, hasMetadata } from '@stone-js/core'
import { ValidationServiceProvider } from '../ValidationServiceProvider'
import { refuseUnregisteredSchemas } from '../hooks/refuseUnregisteredSchemas'
import { MetaValidateRouteMiddleware } from '../middleware/ValidateRouteMiddleware'

/**
 * Validation configuration bucket (`stone.validation`).
 */
export interface ValidationConfig extends ValidationOptions {}

/**
 * Application config augmented with the validation bucket.
 */
export interface ValidationAppConfig extends Partial<AppConfig> {
  validation: ValidationConfig
}

/**
 * Blueprint for the validation module.
 */
export interface ValidationBlueprint extends StoneBlueprint {
  stone: ValidationAppConfig
}

/**
 * Startup check: refuses an application whose one handler carries `@Validate` while no router runs.
 *
 * `@Validate` is read by a route middleware, and a route middleware only runs when a router dispatches
 * to the handler. In an application with no router (one handler) the declaration was recorded and
 * read by nobody: the application started, and the handler would receive a body nobody checked. Whether a router
 * is in play is known from the blueprint alone: the router makes itself the event handler, so a
 * handler that still carries the declaration is one nothing dispatches to by route. Failing here,
 * once, before any event, is the answer that cannot be missed.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming the handler and what to enable.
 */
function refuseValidateWithoutRouter ({ blueprint }: AdapterHookListenerContext): void {
  const { module } = blueprint.get<{ module?: unknown }>('stone.kernel.eventHandler', {})

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, VALIDATE_KEY)) { return }

  const name = module.name === '' ? 'The application handler' : module.name

  throw new SetupError(
    `${name} carries \`@Validate\`, but this application has no router. \`@Validate\` is read by a route ` +
    'middleware, and without a router nothing dispatches to the handler by route, so the declaration ' +
    'would be ignored and the handler would receive a body nobody checked.\n' +
    'Enable the router with `@Routing()` or `routerBlueprint`, or remove the declaration.'
  )
}

/**
 * Opt-in blueprint: import and register it to enable validation.
 *
 * It contributes the validation service provider and the route middleware that validates what a
 * route declared under `validation`. Both `stone.providers` and `stone.router.middleware` are
 * arrays, so this merges with the rest of the app rather than replacing anything.
 *
 * The route middleware is a no-op on routes that declare nothing, so enabling validation costs an
 * application that does not use it one function call per request.
 */
export const validationBlueprint: ValidationBlueprint = {
  stone: {
    validation: {},
    // Once, when the application starts: whether a route's rule set is registered is known from the
    // blueprint, and would otherwise be a 500 for the first caller of that route.
    lifecycleHooks: {
      onStart: [refuseValidateWithoutRouter, refuseUnregisteredSchemas]
    },
    providers: [
      ValidationServiceProvider
    ],
    router: {
      middleware: [
        MetaValidateRouteMiddleware
      ],
      // Enabling the module is what makes `validation` (and `@Validate`) a check that runs: without
      // this claim the router refuses to start an application whose route declares it, instead of
      // serving the route with an input nobody checked.
      enforcedOptions: ['validation']
    }
  }
}

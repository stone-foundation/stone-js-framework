import { ValidationOptions } from '../declarations'
import { AppConfig, StoneBlueprint } from '@stone-js/core'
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
      onStart: [refuseUnregisteredSchemas]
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

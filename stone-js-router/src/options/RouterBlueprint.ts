import { RouterErrorHandler } from '../RouterErrorHandler'
import { RouterServiceProvider } from '../RouterServiceProvider'
import { refuseDuplicateRoutes } from '../hooks/refuseDuplicateRoutes'
import { ClassDispatcher } from '../dispatchers/ClassDispatcher'
import { RouterOptions, StoneIncomingEvent } from '../declarations'
import { CallableDispatcher } from '../dispatchers/CallableDispatcher'
import { RedirectDispatcher } from '../dispatchers/RedirectDispatcher'
import { ComponentDispatcher } from '../dispatchers/ComponentDispatcher'
import { AppConfig, OutgoingResponse, StoneBlueprint } from '@stone-js/core'
import { metaRouterBlueprintMiddleware } from '../middleware/BlueprintMiddleware'
import { hostMatcher, methodMatcher, protocolMatcher, uriMatcher } from '../matchers'

/**
 * Defines the configuration options for the router.
 */
export interface RouterConfig<
  IncomingEventType extends StoneIncomingEvent = StoneIncomingEvent,
  OutgoingResponseType = unknown
> extends RouterOptions<IncomingEventType, OutgoingResponseType> {}

/**
 * Extends the base application configuration to include router-specific settings.
 */
export interface RouterAppConfig<
  IncomingEventType extends StoneIncomingEvent = StoneIncomingEvent,
  OutgoingResponseType = unknown
> extends Partial<AppConfig<IncomingEventType, OutgoingResponse>> {
  /** Router-specific configuration. */
  router: Partial<RouterConfig<IncomingEventType, OutgoingResponseType>>
}

/**
 * Blueprint for defining router-specific behavior and configuration.
 */
export interface RouterBlueprint<
  IncomingEventType extends StoneIncomingEvent = StoneIncomingEvent,
  OutgoingResponseType = unknown
> extends StoneBlueprint<IncomingEventType, OutgoingResponse> {
  /** Configuration and behavior definitions for the router application. */
  stone: RouterAppConfig<IncomingEventType, OutgoingResponseType>
}

/**
 * Default blueprint configuration for the router.
 */
export const routerBlueprint: RouterBlueprint = {
  stone: {
    blueprint: {
      middleware: metaRouterBlueprintMiddleware
    },
    kernel: {
      errorHandlers: {
        RouterError: {
          isClass: true,
          module: RouterErrorHandler
        },
        RouteNotFoundError: {
          isClass: true,
          module: RouterErrorHandler
        },
        MethodNotAllowedError: {
          isClass: true,
          module: RouterErrorHandler
        }
      }
    },
    providers: [
      RouterServiceProvider
    ],
    // Once, when the application starts: a route declared twice is known from the definitions, and
    // would otherwise fail every event, the routes declared once included.
    lifecycleHooks: {
      onStart: [refuseDuplicateRoutes]
    },
    router: {
      rules: {},
      maxDepth: 5,
      maxUriLength: 2048,
      defaults: {},
      bindings: {},
      strict: false,
      matchers: [
        uriMatcher,
        hostMatcher,
        methodMatcher,
        protocolMatcher
      ],
      middleware: [],
      definitions: [],
      // What a route may declare that only a module enforces. Data, not imports: the router names the
      // keys and the packages, and a module that is enabled claims its own through
      // `stone.router.enforcedOptions`. The metadata keys are strings by convention, so a handler
      // decorator is found by key without the module being loaded.
      guardedOptions: {
        auth: { package: '@stone-js/auth', activate: '@Auth() or authBlueprint', decorator: '@Protect', metadataKey: '@stone-js/auth/protect' },
        authz: { package: '@stone-js/authz', activate: '@Authz() or authzBlueprint', decorator: '@Can', metadataKey: '@stone-js/authz/can' },
        validation: { package: '@stone-js/validation', activate: '@Validation() or validationBlueprint', decorator: '@Validate', metadataKey: '@stone-js/validation/validate' },
        rateLimit: { package: '@stone-js/rate-limit', activate: '@RateLimit() or rateLimitBlueprint', decorator: '@Throttle', metadataKey: '@stone-js/rate-limit/throttle' },
        resource: { package: '@stone-js/resources', activate: '@Resources() or resourcesBlueprint', decorator: '@Returns', metadataKey: '@stone-js/resources/returns' }
      },
      dispatchers: {
        class: ClassDispatcher,
        redirect: RedirectDispatcher,
        callable: CallableDispatcher,
        component: ComponentDispatcher
      },
      skipMiddleware: false
    }
  }
}

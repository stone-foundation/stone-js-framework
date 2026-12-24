import { RouteMapper } from '../RouteMapper'
import { RouteCollection } from '../RouteCollection'
import { RouterErrorHandler } from '../RouterErrorHandler'
import { RouterServiceProvider } from '../RouterServiceProvider'
import { ClassDispatcher } from '../dispatchers/ClassDispatcher'
import { RouterOptions, StoneIncomingEvent } from '../declarations'
import { CallableDispatcher } from '../dispatchers/CallableDispatcher'
import { RedirectDispatcher } from '../dispatchers/RedirectDispatcher'
import { ComponentDispatcher } from '../dispatchers/ComponentDispatcher'
import { AppConfig, BlueprintContext, IBlueprint, OutgoingResponse, StoneBlueprint } from '@stone-js/core'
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
 * Builds the application's routes once, as soon as the whole blueprint is known.
 *
 * The router builds its routes from `stone.router.definitions` when a request first asks for it,
 * and the container that holds it is rebuilt for every event. A mistake in the definitions, two
 * handlers declaring the same route above all, therefore surfaced as a 500 on EVERY request, the
 * healthy routes included, and nothing at start said so. This builds them the way the router will,
 * at the first moment the routes are all known (every module, every middleware that adds a route,
 * has run), so the application refuses to start and says which routes clash.
 *
 * It does not change what a route is, only when a bad definition is found.
 *
 * @param context - The blueprint context, once the blueprint is prepared.
 * @throws {RouterError} When the definitions cannot be turned into routes.
 */
const assertRoutesCanBeBuilt = ({ blueprint }: BlueprintContext<IBlueprint>): void => {
  const options = blueprint.get<RouterOptions<StoneIncomingEvent>>('stone.router', {} as any)

  RouteCollection.create(RouteMapper.create<StoneIncomingEvent>(options).toRoutes(options.definitions))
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
    lifecycleHooks: {
      onBlueprintPrepared: [assertRoutesCanBeBuilt]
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

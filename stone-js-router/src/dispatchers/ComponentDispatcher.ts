import { Route } from '../Route'
import { RouterError } from '../errors/RouterError'
import { ClassDispatcher } from './ClassDispatcher'
import { CallableDispatcher } from './CallableDispatcher'
import {
  Promiseable,
  isFunctionModule,
  isMetaClassModule,
  isObjectLikeModule
} from '@stone-js/core'
import {
  IDispatcher,
  IIncomingEvent,
  DispatcherContext,
  DependencyResolver,
  IComponentEventHandler,
  LazyComponentEventHandler,
  MetaComponentEventHandler
} from '../declarations'

/**
 * ComponentDispatcher
 *
 * A component dispatcher for dispatching component-based event handlers.
 */
export class ComponentDispatcher<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> implements IDispatcher<IncomingEventType, OutgoingResponseType> {
  /**
   * Create a new instance of ClassDispatcher
   *
   * @param resolver - The dependency resolver
   */
  constructor (private readonly resolver: DependencyResolver) {}

  /**
   * Get the name of the handler
   *
   * @param route - The route
   * @returns The name of the handler
   */
  async getName (route: Route<IncomingEventType, OutgoingResponseType>): Promise<string> {
    if (
      isObjectLikeModule<MetaComponentEventHandler<IncomingEventType, OutgoingResponseType>>(
        route.options.handler
      )
    ) {
      route.options.handler.module = await this.resolveHandlerModule(route.options.handler)
    }

    if (isMetaClassModule(route.options.handler)) {
      return new ClassDispatcher<IncomingEventType, OutgoingResponseType>(this.resolver).getName(route)
    } else {
      return new CallableDispatcher<IncomingEventType, OutgoingResponseType>(this.resolver).getName(route)
    }
  }

  /**
   * For the component we don't resolve the handler here.
   * So Component third party library can handle all the logic.
   *
   * @param context - The dispatcher context
   * @returns The outgoing response
   * @throws {RouterError} If the action is not found in the handler
  */
  dispatch (
    { route }: DispatcherContext<IncomingEventType, OutgoingResponseType>
  ): Promiseable<OutgoingResponseType> {
    if (
      isObjectLikeModule<IComponentEventHandler<IncomingEventType, OutgoingResponseType>>(
        route.options?.handler
      )
    ) {
      return route.options.handler as OutgoingResponseType
    }

    throw new RouterError('No component found')
  }

  /**
   * Resolves the handler module if it is a lazy-loaded module.
   * Lazy module are modules that are loaded only when needed.
   * They are defined using dynamic imports `import('lazy-module.mjs').then(v => v.myModule)`.
   * Note: Lazy-loaded only applies to class and functional handlers.
   *
   * @param handler - The handler to resolve.
   * @returns The resolved handler module.
  */
  private async resolveHandlerModule<HandlerType>(
    handler: MetaComponentEventHandler<IncomingEventType, OutgoingResponseType>
  ): Promise<HandlerType> {
    if (
      handler.lazy === true &&
      isFunctionModule<LazyComponentEventHandler<IncomingEventType, OutgoingResponseType>>(handler.module)
    ) {
      const resolved = await handler.module() as HandlerType

      // The handler is shared, so it only says `lazy: false` once its module really is the loaded one,
      // and both change together. A load that fails (a page file gone after a deploy, a dropped
      // network) leaves it lazy, with its loader, so the next call loads it again.
      handler.module = resolved as MetaComponentEventHandler<IncomingEventType, OutgoingResponseType>['module']
      handler.lazy = false
      return resolved
    }
    return handler.module as HandlerType
  }
}

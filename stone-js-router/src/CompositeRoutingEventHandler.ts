import type { Router } from './Router'
import { KeyRouter } from './KeyRouter'
import { StoneIncomingEvent } from './declarations'
import { KeyRoutingEventHandler } from './KeyRoutingEventHandler'
import { IBlueprint, IContainer, IncomingEvent } from '@stone-js/core'

/**
 * Options for the {@link CompositeRoutingEventHandler}.
 */
export interface CompositeRoutingEventHandlerOptions {
  blueprint: IBlueprint
  container: IContainer
  keyRouter: KeyRouter
}

/**
 * The kernel event handler of an application that routes by key AND by path.
 *
 * Installed as `stone.kernel.eventHandler` when `@KeyRouting()` and `@Routing()` are both enabled,
 * in place of either one's own handler. It decides, event by event and keeping nothing between two:
 *
 * - an event the key extractor finds a routing key on is a keyed event (a socket frame, a bus event):
 *   it goes to the key router, and only there. A key nobody routes is what the light router has
 *   always made of it: nothing, or a `KeyRoutingError` when `stone.keyRouting.strict` is set. It is
 *   never offered to the path routes.
 * - any other event (an HTTP request) goes to the path router, and only there. A path nobody routes
 *   is a `RouteNotFoundError`, a 404, as it is for an application that only routes by path.
 *
 * What makes an event a keyed one is the extractor, `stone.keyRouting.source` or
 * `stone.keyRouting.extractor`, so the same configuration that routes the keyed events says which
 * ones they are. It reads the metadata the adapter filled, which the sender of a request does not
 * control.
 *
 * It extends the light handler and never imports the full `Router` as a value: the path router is
 * resolved from the container when the first path event needs it, so a keyed event does not pay for
 * building the path routes, and a bundle of an application that only routes by key never reaches them.
 */
export class CompositeRoutingEventHandler extends KeyRoutingEventHandler {
  private readonly container: IContainer

  /**
   * Create a CompositeRoutingEventHandler.
   *
   * @param options - The handler options.
   * @returns A new handler.
   */
  static override create (options: CompositeRoutingEventHandlerOptions): CompositeRoutingEventHandler {
    return new this(options)
  }

  /**
   * @param options - The handler options (injected by the container).
   */
  constructor ({ blueprint, container, keyRouter }: CompositeRoutingEventHandlerOptions) {
    super({ blueprint, keyRouter })
    this.container = container
  }

  /**
   * Send an event that carries no routing key to the path router.
   *
   * @param event - The incoming event.
   * @returns The outgoing response.
   * @throws {RouteNotFoundError} When no path route matches.
   */
  protected override async handleUnkeyed (event: IncomingEvent): Promise<unknown> {
    return await this.container.make<Router>('router').dispatch(event as StoneIncomingEvent)
  }
}

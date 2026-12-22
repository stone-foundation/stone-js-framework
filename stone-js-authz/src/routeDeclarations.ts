import type { IIncomingEvent } from '@stone-js/router'
import type { CanInput } from './decorators/Can'

/**
 * The `authz` key of a route, type-checked where the route is written.
 *
 * `@stone-js/router` carries the keys a module declares on a route and never reads them, so its
 * `RouteDefinition` ends in an index signature and accepts anything under any name. This adds the key
 * `@stone-js/authz` reads, from this package, so the router still names nobody.
 *
 * It is type-only. Nothing of the router is imported at run time, and an application that does not
 * install it keeps the index signature, where any key is still accepted.
 */
declare module '@stone-js/router' {
  // The merged declaration repeats the type parameters of the interface it extends (TS2428).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface RouteDefinition<IncomingEventType extends IIncomingEvent = IIncomingEvent, OutgoingResponseType = unknown> {
    /** An ability, the name of a policy, or several of either that must all hold. */
    authz?: CanInput | undefined
  }
}

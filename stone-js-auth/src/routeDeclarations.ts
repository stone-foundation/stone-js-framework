import type { IIncomingEvent } from '@stone-js/router'
import type { ProtectInput } from './decorators/Protect'

/**
 * The `auth` key of a route, type-checked where the route is written.
 *
 * `@stone-js/router` carries the keys a module declares on a route and never reads them, so its
 * `RouteDefinition` ends in an index signature and accepts anything under any name. This adds the key
 * `@stone-js/auth` reads, from this package, so the router still names nobody.
 *
 * It is type-only. Nothing of the router is imported at run time, and an application that does not
 * install it keeps the index signature, where any key is still accepted.
 */
declare module '@stone-js/router' {
  // The merged declaration repeats the type parameters of the interface it extends (TS2428).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface RouteDefinition<IncomingEventType extends IIncomingEvent = IIncomingEvent, OutgoingResponseType = unknown> {
    /** `true` for authentication alone, or the scope (or scopes) the caller must hold. */
    auth?: ProtectInput | undefined
  }
}

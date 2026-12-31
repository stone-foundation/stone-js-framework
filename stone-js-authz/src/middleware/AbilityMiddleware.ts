import { IAuthorizer } from '../declarations'
import { NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

/**
 * Kernel/route middleware that builds the CASL ability for the current principal and attaches it
 * to the event (`ability` metadata), so route guards (`authorize(...)`) and handlers can consult
 * it without rebuilding it. The principal comes from `event.getUser()` (populated by
 * `@stone-js/auth`, or anonymous).
 */
export class AbilityMiddleware {
  private readonly authorizer: IAuthorizer

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ authorizer }: { authorizer: IAuthorizer }) {
    this.authorizer = authorizer
  }

  /**
   * @param event - The incoming event.
   * @param next - The next middleware.
   * @returns The outgoing response.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    // A kernel middleware sees every event the application receives, and a command or a queued job
    // carries no principal to read. It builds an ability for what it knows how to read and lets the
    // rest through: the rules of a route are enforced by the route middleware, where there is a route.
    if (typeof event.getUser !== 'function') { return await next(event) }

    event.setMetadataValue('ability', this.authorizer.abilityFor(event.getUser()))
    return await next(event)
  }
}

/**
 * Meta middleware for attaching the ability.
 *
 * The ability is built from the caller, so it must be built after `@stone-js/auth` has said who the
 * caller is. Both modules put a middleware on the kernel pipeline, and middleware with the same
 * priority run in the order they were registered, which is the order the application enabled the
 * modules in: `@Auth` written above `@Authz`, or `authzBlueprint` listed before `authBlueprint`, built
 * every ability for an anonymous caller and refused everybody, an administrator included.
 *
 * Authentication keeps the pipeline's default priority (10), so a priority just above it makes the
 * order a fact of the modules rather than of how the application wrote them. Every other kernel
 * middleware (CORS, locale, telemetry, your own) keeps its place relative to authentication. The
 * ability is built after the ones that share the default priority, so a kernel middleware of your own
 * that reads the ability declares a priority above 10.1.
 */
export const MetaAbilityMiddleware: MetaMiddleware = { module: AbilityMiddleware, isClass: true, priority: 10.1 }

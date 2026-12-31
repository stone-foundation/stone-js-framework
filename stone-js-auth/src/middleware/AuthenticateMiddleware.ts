import { IBlueprint, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { AuthOptions, IAuthenticator } from '../declarations'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

/**
 * Kernel/route middleware that authenticates the request from its `Authorization: Bearer` token.
 *
 * If a token is present it is verified (an invalid/expired token raises `AuthenticationError` →
 * `401`); the verified claims are stored on the event (`auth` metadata) and the mapped principal
 * is exposed via `event.getUser()`. If no token is present the request continues anonymously —
 * enforce presence per route with `requireAuth()` / `requireScopes()`.
 */
export class AuthenticateMiddleware {
  private readonly authenticator: IAuthenticator
  private readonly resolveUser: NonNullable<AuthOptions['resolveUser']>

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ authenticator, blueprint }: { authenticator: IAuthenticator, blueprint: IBlueprint }) {
    this.authenticator = authenticator
    this.resolveUser = blueprint.get<AuthOptions>('stone.auth', {}).resolveUser ?? ((claims) => claims)
  }

  /**
   * @param event - The incoming event.
   * @param next - The next middleware.
   * @returns The outgoing response.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    // This is a kernel middleware, so it sees every event the application receives, and a command or
    // a queued job has no `Authorization` header to read. It authenticates what it knows how to read
    // and lets the rest through: refusing an event for lacking an HTTP request would break every
    // application that mixes contexts, and a route that must be protected is protected by the
    // route middleware, which only runs where there is a route.
    if (typeof event.getHeader !== 'function') { return await next(event) }

    // `getHeader`, never `get`: the event's `get()` deliberately refuses to read headers, because it
    // also reads the query string and the body. Reading a bearer token through it did two wrong
    // things at once, so the real `Authorization` header was ignored and every request stayed
    // anonymous, while `?Authorization=...` would have been accepted in its place.
    const token = String(event.getHeader<string>('Authorization', '')).replace(/^Bearer\s+/i, '').trim()

    if (token.length > 0) {
      const claims = await this.authenticator.verify(token)
      // Awaited: resolving a principal is a store lookup in any real application. Awaiting a
      // synchronous resolver's plain value is a no-op, so both forms work unchanged. The event goes
      // along as the second argument: what a first account depends on (the channel, the address,
      // the language) is in the request and not in the token.
      const user = await this.resolveUser(claims, event)
      event.setMetadataValue('auth', claims)
      event.setUserResolver(() => user)
    }

    return await next(event)
  }
}

/**
 * Meta middleware for authenticating incoming events.
 */
export const MetaAuthenticateMiddleware: MetaMiddleware = { module: AuthenticateMiddleware, isClass: true }

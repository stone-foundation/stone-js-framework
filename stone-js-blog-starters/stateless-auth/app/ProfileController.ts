import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { JwtClaims } from '@stone-js/auth'

/**
 * ProfileController
 *
 * `auth: true` is declared on the route: anonymous calls answer 401. It is data on the route
 * rather than a function in a list, which lets a contract (OpenAPI) say the endpoint is protected.
 * The option is read by a middleware that `@Auth()` registers, so an application that declares it
 * without enabling `@Auth()` refuses to start; `requireAuth()` (see TaskController) needs no such check.
 */
@EventHandler('/me')
export class ProfileController {
  /** The verified principal: the claims of the token, read with `getUser()`. */
  @Get('/', { auth: true })
  me (event: IncomingHttpEvent): JwtClaims {
    // `getUser()`, never `get('user')`: `get()` reads route params, the body and the query string,
    // which the caller controls. The principal comes from the verified token only.
    return event.getUser<JwtClaims>()
  }
}

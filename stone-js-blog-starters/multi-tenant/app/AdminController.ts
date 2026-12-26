import { EventHandler, Get } from '@stone-js/router'
import { JsonHttpResponse } from '@stone-js/http-core'

/**
 * AdminController
 *
 * The admin surface lives on its own host. The host is declared on the route itself, not on the
 * controller: in 0.8.20 a `domain` set on a controller is not applied to its routes, which would then
 * answer on every host.
 *
 * A host is a filter, not a credential. Guard these routes with auth as well.
 */
@EventHandler('/')
export class AdminController {
  @Get('/admin', { domain: 'admin.example.com' }) // answers on this host only
  @JsonHttpResponse(200)
  home (): { surface: string } {
    return { surface: 'admin' }
  }
}

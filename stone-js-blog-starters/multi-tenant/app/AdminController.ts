import { EventHandler, Get } from '@stone-js/router'
import { JsonHttpResponse } from '@stone-js/http-core'

/**
 * AdminController
 *
 * The admin surface lives on its own host. The host is declared on the route here; a `domain` on
 * the controller would reach every route in it as well.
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

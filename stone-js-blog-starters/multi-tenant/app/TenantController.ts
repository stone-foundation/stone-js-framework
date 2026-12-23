import { Tenant } from './TenantService'
import { MetaResolveTenant } from './ResolveTenant'
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

/**
 * TenantController
 *
 * The guard covers the whole controller, so a handler here always has a tenant and never looks at a
 * host. `acme.example.com/dashboard` and `globex.example.com/dashboard` run this same code.
 */
@EventHandler('/', { middleware: [MetaResolveTenant] })
export class TenantController {
  /** The tenant's dashboard, for the tenant the guard resolved from the host. */
  @Get('/dashboard')
  @JsonHttpResponse(200)
  dashboard (event: IncomingHttpEvent): Tenant {
    return event.getMetadataValue<Tenant>('tenant') as Tenant
  }
}

import { TenantService } from './TenantService'
import { IMiddleware, MetaMiddleware, NextMiddleware } from '@stone-js/core'
import { NotFoundError, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

/**
 * ResolveTenant
 *
 * The guard. It is the only place in the app that reads a host: it turns `event.hostname` (the name
 * only, lower case, no port) into a tenant, refuses a host that maps to nobody, and stores the tenant
 * on this event. Handlers read it with `event.getMetadataValue('tenant')`, never with `event.get`,
 * which would also believe a `?tenant=` in the query string.
 */
export class ResolveTenant implements IMiddleware<IncomingHttpEvent, OutgoingHttpResponse> {
  private readonly tenantService: TenantService

  constructor ({ tenantService }: { tenantService: TenantService }) {
    this.tenantService = tenantService
  }

  async handle (
    event: IncomingHttpEvent,
    next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>
  ): Promise<OutgoingHttpResponse> {
    const tenant = this.tenantService.fromHost(event.hostname)

    if (tenant === undefined) {
      throw new NotFoundError('No tenant at ' + event.hostname) // never reaches a handler
    }

    event.setMetadataValue('tenant', tenant) // on this event only
    return await next(event)
  }
}

/** The guard as a route middleware: a class the container builds, so it can receive the service. */
export const MetaResolveTenant: MetaMiddleware<IncomingHttpEvent, OutgoingHttpResponse> = {
  module: ResolveTenant,
  isClass: true
}

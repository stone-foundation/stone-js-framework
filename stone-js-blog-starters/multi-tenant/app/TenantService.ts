import { Service } from '@stone-js/core'

/** What the app knows about a tenant. */
export interface Tenant {
  id: string
  plan: string
  seats: number
}

/**
 * TenantService
 *
 * Stands in for your tenant table: in a real app this is a database or a cache you choose.
 * Stone.js keeps nothing between events, so a shared store is always yours. The table below is
 * constant data that is rebuilt with the service on every event, it is not state.
 *
 * @Service({ alias }) registers it in the container under `tenantService`, so a class built by the
 * container receives it by destructuring that name.
 */
@Service({ alias: 'tenantService' })
export class TenantService {
  private readonly tenants = new Map<string, Tenant>([
    ['acme', { id: 'acme', plan: 'enterprise', seats: 250 }],
    ['globex', { id: 'globex', plan: 'team', seats: 12 }]
  ])

  /** acme.example.com is the tenant acme. Any other host is nobody. */
  fromHost (hostname: string): Tenant | undefined {
    const [label, ...rest] = hostname.split('.')
    return rest.join('.') === 'example.com' ? this.tenants.get(label) : undefined
  }
}

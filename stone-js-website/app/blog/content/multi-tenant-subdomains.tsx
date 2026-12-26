import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'multi-tenant-subdomains'

/**
 * Blog: Multi-tenancy with subdomain routing (host as the tenant, resolved once).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class MultiTenantSubdomains implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          Every SaaS reaches the same fork: <code>acme.yourapp.com</code> and{' '}
          <code>globex.yourapp.com</code> are one product serving different data. The usual shortcut is
          to read the <code>Host</code> header in whichever handler needs it, and soon every handler has
          its own way of finding the tenant, one of which forgets to check that the tenant exists.
          Resolve it once, from the host, before any handler runs.
        </p>

        <h2>The tenant is in the host, so read the host at the door</h2>
        <p>
          The tenant is part of the address, so it belongs at the boundary, not in handler code. Every
          HTTP event carries the host as <code>event.hostname</code>: the name only, lower case, no
          port. The adapter builds it from the <code>Host</code> header. An <code>X-Forwarded-Host</code>{' '}
          header is believed only when the connection comes from an address you list under{' '}
          <code>stone.http.proxies.trustedIp</code>, which is empty by default. That matters here: a
          tenant derived from a header any client can set is a tenant any client can choose. The Node
          HTTP adapter and the AWS Lambda HTTP adapter derive the host the same way.
        </p>
        <p>
          The starter reads that list from the environment, so the address range of your load balancer
          is deployment configuration and not code:{' '}
          <code>TRUSTED_PROXY_IPS=10.0.0.0/8</code>, comma separated. Left empty, no forwarded header
          is believed, and a forwarded host that names no tenant is a 404 like any other.
        </p>
        <Code file='app/ProxyConfiguration.ts'>{`import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

@Configuration()
export class ProxyConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    // Your load balancer's address range. Empty by default: no forwarded header is believed.
    const trustedIp = getString('TRUSTED_PROXY_IPS', '')
      .split(',')
      .map((range) => range.trim())
      .filter((range) => range !== '')

    blueprint.set('stone.http.proxies.trustedIp', trustedIp)
  }
}`}</Code>

        <Diagram
          caption='The host is read once, by a guard, before any handler. The tenant rides the event; an unknown host never gets past the guard.'
          nodes={[
            { label: 'acme.example.com', sub: 'a tenant request', kind: 'client' },
            { label: 'Tenant guard', sub: 'host to tenant, or 404', kind: 'context' },
            { label: 'Handler', sub: 'reads the tenant', kind: 'domain' },
            { label: "Tenant's data", sub: 'a store you choose', kind: 'store' }
          ]}
        />

        <h2>Resolve it once, in a guard</h2>
        <p>
          The guard turns the host into a tenant, rejects a host that maps to nobody, and stores the
          tenant on the event. Nothing else in the app parses a host. The application is only the
          router and an adapter:
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp, LogLevel } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'MultiTenant', logger: { level: LogLevel.INFO } })
export class Application {}`}</Code>
        <p>
          The lookup below is a table standing in for your tenant store.
        </p>
        <Code file='app/TenantService.ts'>{`import { Service } from '@stone-js/core'

export interface Tenant {
  id: string
  plan: string
  seats: number
}

/**
 * Stands in for your tenant table: in a real app this is a database or a cache you choose.
 * Stone.js keeps nothing between events, so a shared store is always yours. The table below is
 * constant data, rebuilt with the service on every event: it is not state.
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
}`}</Code>
        <Code file='app/ResolveTenant.ts'>{`import { TenantService } from './TenantService'
import { IMiddleware, MetaMiddleware, NextMiddleware } from '@stone-js/core'
import { NotFoundError, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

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

export const MetaResolveTenant: MetaMiddleware<IncomingHttpEvent, OutgoingHttpResponse> = {
  module: ResolveTenant,
  isClass: true
}`}</Code>
        <p>
          Attach the guard to the controller and every route in it is covered. The handler reads the
          tenant and does its work; it never looks at a host.
        </p>
        <Code file='app/TenantController.ts'>{`import { Tenant } from './TenantService'
import { MetaResolveTenant } from './ResolveTenant'
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/', { middleware: [MetaResolveTenant] }) // the guard covers the whole controller
export class TenantController {
  @Get('/dashboard')
  @JsonHttpResponse(200)
  dashboard (event: IncomingHttpEvent): Tenant {
    return event.getMetadataValue<Tenant>('tenant') as Tenant
  }
}`}</Code>
        <p>
          Read the tenant with <code>getMetadataValue</code>, not <code>event.get</code>. The{' '}
          <code>get</code> lookup tries route parameters, then the body, then the query string, and
          only then the metadata, so <code>?tenant=globex</code> would answer for a tenant the guard
          resolved as <code>acme</code>. <code>getMetadataValue</code> looks nowhere else.
        </p>

        <h2>Give the admin its own host</h2>
        <p>
          A route can be scoped to a host with <code>domain</code>. A route with a literal host answers
          on that host, which is how an admin surface stays apart from the tenant one. Declare it on
          the route itself, as below: in 0.8.20 a <code>domain</code> set on the controller is not
          applied to its routes, which then answer on every host. A host pattern such as{' '}
          <code>{'{tenant}.example.com'}</code> does not capture a route parameter either, which is why
          the guard reads <code>event.hostname</code>.
        </p>
        <Code file='app/AdminController.ts'>{`import { EventHandler, Get } from '@stone-js/router'
import { JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/')
export class AdminController {
  @Get('/admin', { domain: 'admin.example.com' }) // answers on this host only
  @JsonHttpResponse(200)
  home (): { surface: string } {
    return { surface: 'admin' }
  }
}`}</Code>
        <p>
          Keeping <code>admin</code> from being a tenant needs no pattern: it is not in the tenant
          table, so on the tenant routes <code>admin.example.com</code> is a 404 like any unknown host.
        </p>

        <h2>Prove it with different hosts</h2>
        <p>
          The <code>@stone-js/testing</code> package boots the real app in memory and sends an event
          through the full kernel, so a test can send the same path to several hosts and read what each
          one gets. Write the host without a port in a test event: one built with a port is compared
          with the port, and a route's <code>domain</code> then does not match. A real request whose{' '}
          <code>Host</code> header carries a port still matches.
        </p>
        <Code file='tests/tenants.spec.ts'>{`import { createTestApp, TestResponse } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const app = await createTestApp()
const get = async (url: string): Promise<TestResponse> => await app.send(makeIncomingHttpEvent({ url }))

describe('tenant by subdomain', () => {
  it('serves each tenant its own data from the same route', async () => {
    expect((await get('http://acme.example.com/dashboard')).json()).toMatchObject({ id: 'acme', seats: 250 })
    expect((await get('http://globex.example.com/dashboard')).json()).toMatchObject({ id: 'globex', seats: 12 })
  })

  it('answers 404 for an unknown tenant and for the reserved host', async () => {
    expect((await get('http://initech.example.com/dashboard')).statusCode).toBe(404)
    expect((await get('http://admin.example.com/dashboard')).statusCode).toBe(404)
  })

  it('keeps the admin surface on its own host', async () => {
    expect((await get('http://admin.example.com/admin')).statusCode).toBe(200)
    expect((await get('http://acme.example.com/admin')).statusCode).toBe(404)
  })

  it('never lets a query string choose the tenant', async () => {
    expect((await get('http://acme.example.com/dashboard?tenant=globex')).json()).toMatchObject({ id: 'acme' })
  })

  it('keeps simultaneous requests apart', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 'acme' : 'globex'))
    const replies = await Promise.all(ids.map(async (id) => await get('http://' + id + '.example.com/dashboard')))
    expect(replies.map((reply) => reply.json<{ id: string }>().id)).toEqual(ids)
  })
})`}</Code>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>It routes, it does not isolate your data.</strong> The guard tells every handler which tenant is calling. Keeping one tenant out of another's rows is the job of your queries: every read and write carries the tenant id.</li>
          <li><strong>Nothing is kept between requests.</strong> The tenant lives on one event and is gone with it. A per-tenant cache, quota counter or settings store belongs to a store or driver you choose, and the guard's lookup runs on every request.</li>
          <li><strong>A host is a filter, not part of a route's identity.</strong> The same method and path cannot be declared for two hosts: the router refuses the duplicate and every request then answers <code>500</code>. Give each surface its own paths, as <code>/admin</code> above.</li>
          <li><strong>A host is not a credential.</strong> <code>domain</code> keeps the admin routes off the tenant hosts, it does not authenticate anyone. Guard those routes with auth as well.</li>
          <li><strong>The wildcard is infrastructure.</strong> Pointing <code>*.example.com</code> at your deployment, and a certificate that covers it, are DNS and TLS work outside the framework.</li>
        </ul>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>One place turns a host into a tenant.</strong> Handlers read the result, and an unknown host is refused before any of them runs.</li>
          <li><strong>The host is checked, not trusted.</strong> It must name a tenant you have, and a forwarded host counts only from a proxy you named.</li>
          <li><strong>It is just routing and middleware.</strong> No tenancy framework to adopt, and the guard reads only the event, not the platform.</li>
        </ul>

        <p>
          The <code>multi-tenant</code> starter below is this article as a running app, with tests that
          send one event per host through the real kernel. Scoping a route to a host, and how the
          router chooses between routes, is in{' '}
          <StoneLink to='/docs/routing/matching'>Matching and precedence</StoneLink>. Attaching the
          guard to one route or a whole group is in{' '}
          <StoneLink to='/docs/routing/middleware'>Route middleware</StoneLink>, and the testing
          helpers used above are in <StoneLink to='/docs/extensions/testing'>Testing</StoneLink>.
        </p>
      </ArticleLayout>
    )
  }
}

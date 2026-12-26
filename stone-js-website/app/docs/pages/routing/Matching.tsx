import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/matching'

const RULES_DECL = `
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/')
export class TaskController {
  @Get('/tasks/:id', { rules: { id: /\\d+/ } })   // /tasks/42
  show (event: IncomingHttpEvent) { /* ... */ }

  @Get('/tasks/:slug', { rules: { slug: /[a-z-]+/ } })   // /tasks/ship-the-docs
  bySlug (event: IncomingHttpEvent) { /* ... */ }
}
`

const HOST_DECL = `
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

// The controller is scoped to a host: every route in it answers on {tenant}.example.com only.
@EventHandler('/', { domain: '{tenant}.example.com' })
export class TenantController {
  constructor ({ tenants }: { tenants: TenantService }) { this.tenants = tenants }

  @Get('/dashboard')
  dashboard (event: IncomingHttpEvent) {
    const tenant = event.getParam<string>('tenant')      // from the host, not the path
    return this.tenants.dashboard(tenant)
  }
}
`

const HOST_IMP = `
import { defineEventHandler, defineRoutes } from '@stone-js/router'

class TenantController {
  constructor ({ tenants }) { this.tenants = tenants }

  dashboard (event) {
    const tenant = event.getParam('tenant')              // from the host, not the path
    return this.tenants.dashboard(tenant)
  }
}

// The group carries the host, and its children answer on it.
export const routes = defineRoutes([{
  path: '/',
  domain: '{tenant}.example.com',
  children: [
    { path: '/dashboard', method: 'GET', handler: defineEventHandler(TenantController, { isClass: true, action: 'dashboard' }) }
  ]
}])
`

const RESERVED_DECL = `
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/')
export class SiteController {
  @Get('/admin', { domain: 'admin.example.com' })   // only on that exact host
  admin () { return 'admin' }
}

// {tenant} matches any label, "admin" included: the rule refuses that one.
@EventHandler('/', { domain: '{tenant}.example.com', rules: { tenant: /(?!admin\\.)[a-z0-9-]+/ } })
export class TenantController {
  constructor ({ tenants }: { tenants: TenantService }) { this.tenants = tenants }

  @Get('/dashboard')
  dashboard (event: IncomingHttpEvent) { return this.tenants.dashboard(event.getParam<string>('tenant')) }
}
`

const RESERVED_IMP = `
import { defineRoutes } from '@stone-js/router'

const admin = () => 'admin'
const dashboard = ({ tenants }) => (event) => tenants.dashboard(event.getParam('tenant'))

export const routes = defineRoutes([
  // only on that exact host
  [admin, { path: '/admin', method: 'GET', domain: 'admin.example.com' }],
  // {tenant} matches any label, "admin" included: the rule refuses that one
  [dashboard, {
    isFactory: true,
    path: '/dashboard',
    method: 'GET',
    domain: '{tenant}.example.com',
    rules: { tenant: /(?!admin\\.)[a-z0-9-]+/ }
  }]
])
`

const PROTOCOL_DECL = `
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/')
export class HookController {
  @Post('/hook', { protocolPolicy: 'force-https' })   // only over https
  receive (event: IncomingHttpEvent) { return { received: true } }
}
`

const PROTOCOL_IMP = `
import { defineRoutes } from '@stone-js/router'

const receive = () => ({ received: true })

export const routes = defineRoutes([
  [receive, { path: '/hook', method: 'POST', protocolPolicy: 'force-https' }]   // only over https
])
`

const RULES_IMP = `
import { defineRoutes } from '@stone-js/router'

const showTask = (event) => { /* ... */ }
const showBySlug = (event) => { /* ... */ }

export const routes = defineRoutes([
  [showTask, { path: '/tasks/:id', method: 'GET', rules: { id: /\\d+/ } }],             // /tasks/42
  [showBySlug, { path: '/tasks/:slug', method: 'GET', rules: { slug: /[a-z-]+/ } }]   // /tasks/ship-the-docs
])
`

/**
 * Routing: matching & precedence.
 */
@Page(PATH, { layout: 'docs' })
export class Matching implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Matching & precedence',
      description: 'How the router picks a route: method, path specificity, constraints, and host or protocol, plus how to keep ambiguity out of your table.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Matching & precedence' />
        <Lead>
          When a cause arrives, the router finds the one route that answers it. Knowing how that
          choice is made, and how to make it unambiguous, is what keeps a growing route table
          predictable.
        </Lead>

        <H2>How a route is chosen</H2>
        <p>
          Matching considers, in effect: the HTTP method, then the path pattern, with more specific
          patterns preferred over catch-alls, then any constraints (<code>rules</code>) that must
          hold, and finally host (<code>domain</code>) and protocol (<code>protocolPolicy</code>) if
          declared. A route that fails any of these is skipped, and the next candidate is tried.
        </p>
        <PropsTable nameHeader='Criterion' rows={[
          { name: 'method', type: 'exact', desc: 'The verb must match (or the route must be @Any / list the method).' },
          { name: 'path specificity', type: 'static > param > catch-all', desc: 'A literal segment beats :param, which beats :rest*.' },
          { name: 'rules', type: 'must pass', desc: 'A parameter constraint that fails removes the route from contention.' },
          { name: 'domain', type: 'host pattern', desc: 'Restrict a route to a host. The pattern is compared with the host and the path, never the scheme; a pattern with no port matches any port.' },
          { name: 'protocolPolicy', type: "'force-http' | 'force-https'", desc: 'Restrict a route to one protocol, as the adapter reports it (event.isSecure). Unset, both pass.' },
          { name: 'strict', type: 'boolean', desc: 'When on, trailing-slash and case differences stop a match.' }
        ]} />

        <H2>Keeping the table unambiguous</H2>
        <p>
          Order-independence is the goal: two routes should never both be able to match the same
          request. Use constraints to separate look-alike paths, and reserve catch-alls for genuine
          fallbacks.
        </p>
        <CodeTabs file='app/routes.ts' decl={RULES_DECL} imp={RULES_IMP} />
        <p>
          Each constraint keeps the other route's URLs out, so these two never compete. One
          constraint alone would not be enough: <code>/tasks/42</code> would still match the
          unconstrained route, and when two routes are equally specific, the order they were
          declared in decides.
        </p>

        <H2>Domain & subdomain routing</H2>
        <p>
          A route can be scoped to a host, and the host can itself carry parameters. A subdomain
          parameter turns multi-tenancy into routing: capture the tenant from the host and read it on
          the event like any other route parameter. A controller or a group can carry the domain, and
          every route inside it answers on that host only.
        </p>
        <CodeTabs file='app/TenantRoutes.ts' decl={HOST_DECL} imp={HOST_IMP} />
        <p>
          The pattern is compared with the host and the path of the request, the scheme left out.
          {' '}<code>acme.example.com</code> matches <code>{'{tenant}'}.example.com</code> and
          {' '}<code>tenant</code> is <code>acme</code>; <code>example.com</code> alone does not, and
          neither does <code>a.b.example.com</code>, because a host parameter is one label, up to the
          next dot. The port is not part of the question unless you ask: a pattern with no port
          (<code>admin.example.com</code>) matches the host on any port, a development server's
          {' '}<code>admin.example.com:3000</code> included, and a pattern that names one
          (<code>admin.example.com:3000</code>) matches that port only.
        </p>
        <p>
          Host parameters take constraints too (<code>rules</code>), and a literal host is written the
          same way without braces. Both are in the next example, which also shows the one trap of a
          parameterised host: it matches <em>any</em> label, so <code>admin.example.com/dashboard</code>{' '}
          is a tenant named <code>admin</code> unless a rule refuses that name.
        </p>
        <CodeTabs file='app/SiteRoutes.ts' decl={RESERVED_DECL} imp={RESERVED_IMP} />
        <Callout kind='important' title='A host does not make a path unique'>
          A method and a path can be declared once, <strong>whatever the host</strong>. <code>GET /</code>{' '}
          on <code>admin.example.com</code> and <code>GET /</code> on <code>{'{tenant}'}.example.com</code>{' '}
          are not two routes to the router: it reports <code>Duplicate route detected for "GET./"</code>{' '}
          and the first request answers <code>500</code>. Give the routes of different hosts different
          paths, as above.
        </Callout>

        <H2>Protocol</H2>
        <p>
          A route is restricted to one protocol with <code>protocolPolicy</code>:{' '}
          <code>'force-https'</code> answers secure requests only, <code>'force-http'</code> plain ones
          only, and a route that declares neither answers both. What counts as secure is{' '}
          <code>event.isSecure</code>, which the adapter sets from the connection. A request the policy
          refuses is a request no route matches, so it answers 404, like any other path nobody owns.
        </p>
        <CodeTabs file='app/HookRoutes.ts' decl={PROTOCOL_DECL} imp={PROTOCOL_IMP} />
        <p>
          To apply one policy to every route, set <code>stone.router.protocolPolicy</code>; a route's
          own <code>protocolPolicy</code> wins over it.
        </p>
        <Callout kind='note' title='protocol is not protocolPolicy'>
          A route also accepts a <code>protocol</code> option, and it filters nothing: a route declared
          with <code>{'{'} protocol: 'https' {'}'}</code> answers a plain http request all the same. Use{' '}
          <code>protocolPolicy</code>.
        </Callout>

        <Callout kind='important' title='A missed match is a 404, not a crash'>
          If no route matches, the router raises a <code>RouteNotFoundError</code>, which stands for a
          404. Add a fallback route (next page) to turn that into a friendly page or a custom payload,
          or register an error handler for that name (<StoneLink to='/docs/essentials/errors'>Error handling</StoneLink>).
        </Callout>

        <SeeAlso links={[
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Misc: fallback & current route', path: '/docs/routing/misc' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

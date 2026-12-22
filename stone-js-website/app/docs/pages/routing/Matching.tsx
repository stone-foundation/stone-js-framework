import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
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
      description: 'How the router picks a route: method, path specificity, constraints, and host or scheme, plus how to keep ambiguity out of your table.'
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
          hold, and finally host (<code>domain</code>) and scheme (<code>protocol</code>) if declared.
          A route that fails any of these is skipped, and the next candidate is tried.
        </p>
        <PropsTable nameHeader='Criterion' rows={[
          { name: 'method', type: 'exact', desc: 'The verb must match (or the route must be @Any / list the method).' },
          { name: 'path specificity', type: 'static > param > catch-all', desc: 'A literal segment beats :param, which beats :rest*.' },
          { name: 'rules', type: 'must pass', desc: 'A parameter constraint that fails removes the route from contention.' },
          { name: 'domain / protocol', type: 'optional filter', desc: 'Restrict a route to a host or scheme.' },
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
          the event like any other value.
        </p>
        <Code file='app/routes.ts'>{`@Get('/', { domain: 'admin.example.com' })          // only on that exact host

@EventHandler('/', { domain: '{tenant}.example.com' })   // capture a subdomain
export class TenantController {
  @Get('/dashboard')
  dashboard (event: IncomingHttpEvent) {
    const tenant = event.get<string>('tenant')      // from the host, not the path
    return this.tenants.dashboard(tenant)
  }
}`}</Code>
        <p>
          Host parameters take constraints too (<code>rules</code>), and a whole group can share a
          domain, so an admin subdomain and a tenant subdomain are two groups over the same routes.
        </p>

        <H2>Scheme</H2>
        <Code file='app/routes.ts'>{`@Post('/hook', { protocol: 'https' })              // only over https`}</Code>

        <Callout kind='important' title='A missed match is a 404, not a crash'>
          If no route matches, the router raises a not-found the error handler maps to a 404. Add a
          fallback route (next page) to turn that into a friendly page or a custom payload.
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

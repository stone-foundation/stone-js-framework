import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/middleware'

const DECL = `
import { EventHandler, Get, Post, Delete } from '@stone-js/router'
import { requireAuth, requireScopes } from '@stone-js/auth'
import { authorize } from '@stone-js/authz'
import { validate } from '@stone-js/validation'

@EventHandler('/tasks', { middleware: [requireAuth()] })   // group-wide
export class TaskController {
  @Get('/')
  list () { /* just requireAuth, from the group */ }

  @Post('/', { middleware: [validate({ body: NewTask }), requireScopes('tasks:write')] })
  create (event) { /* group + route middleware, in order */ }

  @Delete('/:id', { middleware: [authorize('delete', 'Task')] })
  remove (event) { /* ... */ }
}
`

const IMP = `
import { defineRoutes } from '@stone-js/router'
import { requireAuth, requireScopes } from '@stone-js/auth'
import { authorize } from '@stone-js/authz'
import { validate } from '@stone-js/validation'

export const routes = defineRoutes([
  [TaskController, { isClass: true, action: 'list', path: '/tasks', method: 'GET',
    middleware: [requireAuth()] }],
  [TaskController, { isClass: true, action: 'create', path: '/tasks', method: 'POST',
    middleware: [requireAuth(), validate({ body: NewTask }), requireScopes('tasks:write')] }],
  [TaskController, { isClass: true, action: 'remove', path: '/tasks/:id', method: 'DELETE',
    middleware: [requireAuth(), authorize('delete', 'Task')] }]
])
`

const EXCLUDE_DECL = `
import { EventHandler, Get } from '@stone-js/router'
import { requireAuth } from '@stone-js/auth'

const signedIn = requireAuth()   // keep the instance: a route names what it drops by reference

@EventHandler('/tasks', { middleware: [signedIn] })
export class TaskController {
  @Get('/')
  list () { /* guarded, from the group */ }

  // A public endpoint inside an otherwise-guarded controller.
  @Get('/public', { excludeMiddleware: [signedIn] })
  publicList () { /* no auth here */ }
}
`

const EXCLUDE_IMP = `
import { defineEventHandler, defineRoutes } from '@stone-js/router'
import { requireAuth } from '@stone-js/auth'

const signedIn = requireAuth()   // keep the instance: a route names what it drops by reference

export const routes = defineRoutes([{
  path: '/tasks',
  middleware: [signedIn],
  children: [
    { path: '/', method: 'GET', handler: defineEventHandler(TaskController, { isClass: true, action: 'list' }) },
    // A public endpoint inside an otherwise-guarded group.
    { path: '/public', method: 'GET', excludeMiddleware: [signedIn],
      handler: defineEventHandler(TaskController, { isClass: true, action: 'publicList' }) }
  ]
}])
`

const SAME_ORG = `
// The route is resolved before its middleware run: the parameter is already on the event.
const sameOrganization = async (event, next) => {
  if (event.getParam('orgCode') !== event.getHeader('x-organization')) {
    throw new ForbiddenError('This is not your organization')
  }
  return next(event)
}
`

const ROUTE_PARAM_DECL = `
import { EventHandler, Get } from '@stone-js/router'
import { ForbiddenError } from '@stone-js/http-core'
${SAME_ORG}
@EventHandler('/orgs')
export class OrganizationController {
  @Get('/:orgCode/tasks', { middleware: [sameOrganization] })
  tasks (event) { return { organization: event.getParam('orgCode') } }
}
`

const ROUTE_PARAM_IMP = `
import { defineRoutes } from '@stone-js/router'
import { ForbiddenError } from '@stone-js/http-core'
${SAME_ORG}
export const routes = defineRoutes([
  [OrganizationController, { isClass: true, action: 'tasks', path: '/orgs/:orgCode/tasks', method: 'GET',
    middleware: [sameOrganization] }]
])
`

const GUARD = `export class OrganizationGuard {
  constructor ({ router, organizations }) {
    this.router = router
    this.organizations = organizations
  }

  async handle (event, next) {
    const orgCode = await this.router.findParam(event, 'orgCode', '')
    if (orgCode !== '' && !await this.organizations.exists(orgCode)) {
      throw new NotFoundError('No organization ' + orgCode)
    }
    return next(event)
  }
}`

const GUARD_DECL = `
import { Middleware } from '@stone-js/core'
import { NotFoundError } from '@stone-js/http-core'

@Middleware({ global: true })   // kernel-wide: it runs before the router
${GUARD}
`

const GUARD_IMP = `
import { defineMiddleware } from '@stone-js/core'
import { NotFoundError } from '@stone-js/http-core'

${GUARD}

export const organizationGuard = defineMiddleware(OrganizationGuard, { isClass: true })
`

const BOUND_PEEK = `// The route is '/tasks/:id', with bindings: { id: findTask } (see Model binding).

// In a layer that runs before the router, or in a route middleware:
const id = await router.findParam(event, 'id')   // '42', the string the URL carried

// Nothing was looked up. The router resolves the Task once, after the route middleware,
// and the handler receives it: event.getParam('id') is the Task there, not '42'.`

/**
 * Routing: route middleware.
 */
@Page(PATH, { layout: 'docs' })
export class Middleware implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Route middleware',
      description: 'Attach middleware per route or per group, in order, to guard and shape the path to a handler. Auth, authorization and validation are all middleware.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Route middleware' />
        <Lead>
          Middleware is where a route states its guarantees in plain sight: who may call it, what the
          input must look like, what happens around it. Auth, authorization and validation from the
          Build section are all just middleware attached here.
        </Lead>

        <H2>Attaching middleware</H2>
        <p>
          Add a <code>middleware</code> array to a route, a controller, or a group. Group middleware
          runs for every route inside; route middleware runs in addition, after the group's, in the
          order listed.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H2>Order and opting out</H2>
        <ul>
          <li><strong>Order</strong>: group middleware first, then route middleware, top to bottom. Put guards before transforms (authenticate, then validate).</li>
          <li><strong>Opt out</strong>: a route in a guarded group can drop an inherited middleware with <code>excludeMiddleware</code>, <strong>by reference</strong>: it names the very function (or class) that was attached.</li>
        </ul>
        <CodeTabs file='app/Tasks.ts' decl={EXCLUDE_DECL} imp={EXCLUDE_IMP} />
        <Callout kind='important' title='A factory call builds a new function each time'>
          <code>requireAuth()</code> returns a new guard on every call, so
          {' '}<code>excludeMiddleware: [requireAuth]</code> names the factory, not the guard the group
          holds, and drops nothing: the route stays guarded, silently. Keep the instance in a
          constant and name it in both places, as above.
        </Callout>

        <H2>Reading a parameter in a route middleware</H2>
        <p>
          A route middleware runs with its route already resolved. The router hands the route the
          parameters of the request before the first route middleware runs, so the middleware reads
          them from the event like the handler does: <code>event.getParam('orgCode')</code>.
          {' '}<code>event.get('orgCode')</code> and <code>event.params.orgCode</code> answer the same
          value. Each request reads the parameters of its own URL.
        </p>
        <CodeTabs file='app/Organizations.ts' decl={ROUTE_PARAM_DECL} imp={ROUTE_PARAM_IMP} />
        <p>
          The value is what the URL carried, a string, or the declared default. When the route binds
          the parameter to a model (<StoneLink to='/docs/routing/binding'>Model binding</StoneLink>), a route
          middleware still reads the raw string: the model is resolved after the route middleware,
          just before the handler, so a guard can refuse a caller before any lookup is made.
        </p>

        <H2>Reading a parameter before the route is resolved</H2>
        <p>
          A kernel middleware runs before the router, so it has no route yet:
          {' '}<code>event.getRoute()</code> is <code>undefined</code> and so is
          {' '}<code>event.getParam('orgCode')</code>. A guard that needs <code>:orgCode</code> there
          asks the router, which matches the route without dispatching it. The same call works from
          any layer:
        </p>
        <CodeTabs file='app/middleware/OrganizationGuard.ts' decl={GUARD_DECL} imp={GUARD_IMP} />
        <PropsTable nameHeader='Method' rows={[
          { name: 'router.findParam(event, name, fallback?)', type: 'Promise<T>', desc: 'One parameter, from any layer: the value the URL carried, or the declared default. It looks up no model and stores nothing, so a bound parameter reads as its raw string. Answers the fallback when no route matches or the route has no such parameter: the 404 belongs to the router at dispatch, not to whoever peeked.' },
          { name: 'router.getBoundRoute(event)', type: 'Promise<Route>', desc: 'The bound route itself, models included. Resolving a model is a lookup, and the router resolves it again at dispatch, so the resolver runs twice. To read a parameter, use findParam. Throws RouteNotFoundError when nothing matches.' }
        ]} />
        <Callout kind='note' title='A peek, not a dispatch'>
          Nothing is emitted, nothing is stored on the route, and the router's own resolution later
          proceeds as if nobody had looked. The match is remembered per event, so a guard reading
          {' '}<code>orgCode</code> and a locale middleware reading <code>lang</code> pay for one
          match, not two. Named in the <code>find*</code> family on purpose: <code>findParam</code>
          {' '}takes an event and may match, where <code>getParam</code> reads the already-dispatched
          current route.
        </Callout>
        <Callout kind='important' title='In a kernel middleware, event.get() is not the route parameter'>
          Without a route, <code>event.get('orgCode')</code> falls through to the body and the query
          string. On <code>/orgs/acme?orgCode=other</code> it answers <code>other</code>, a value the
          caller chose. A policy or a validation that runs before the router reads the parameter with
          {' '}<code>findParam</code>, never with <code>get</code>.
        </Callout>

        <H3>A layer before the router that needs the model</H3>
        <p>
          A policy or a validation that runs before the router reads a bound parameter as its raw
          value. The router resolves the model once, itself, after the route middleware, so a caller
          that a guard refuses costs no lookup, and the lookup is not made twice.
        </p>
        <Code file='app/middleware/policy.ts'>{BOUND_PEEK}</Code>
        <p>
          If the layer needs the model to decide, it looks it up itself from the raw value
          (<code>await this.tasks.find(id)</code>), and the handler keeps receiving the model the
          router resolves. A parameter the URL did not carry, an optional one with no default, reads
          as <code>undefined</code>, or as the fallback you pass.
        </p>

        <Callout kind='note' title='What middleware is'>
          A middleware is a pipe: it receives the event and a <code>next</code>, does work on the way
          in, and can act on the response on the way out. Return early to short-circuit. The
          Middleware concept page covers the model in full; this page is about attaching it to routes.
        </Callout>

        <SeeAlso links={[
          { title: 'Middleware & the pipeline', path: '/docs/foundations/middleware' },
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Model binding', path: '/docs/routing/binding' },
          { title: 'Auth & authorization', path: '/docs/extensions/auth' },
          { title: 'Validation', path: '/docs/extensions/validation' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

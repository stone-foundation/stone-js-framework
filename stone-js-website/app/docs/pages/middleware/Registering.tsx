import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/middleware/registering'

const DECL = `
import { Middleware } from '@stone-js/core'

// Global: runs for every event. 'global: true' registers it kernel-wide.
@Middleware({ global: true, priority: 10 })
export class RequestId { /* ... */ }
`

const IMP = `
import { defineMiddleware } from '@stone-js/core'
import { requestId } from './requestId'

// defineMiddleware registers the pipe kernel-wide, the same place global: true does.
export const requestIdMiddleware = defineMiddleware(requestId, { priority: 10 })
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

const ROUTE_AWARE_DECL = `
import { Middleware, NextMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

@Middleware({ layer: 'router', priority: 5 })
export class ReadsTheRoute {
  handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) {
    // A route has been matched here, and only here.
    const declared = event.getRoute()?.getOption?.('resource')
    return next(event)
  }
}
`

const ROUTE_AWARE_IMP = `
import { defineConfig, NextMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

const readsTheRoute = (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) => {
  // A route has been matched here, and only here.
  const declared = event.getRoute()?.getOption?.('resource')
  return next(event)
}

// The router layer is a blueprint key. defineMiddleware always writes the kernel one.
export const routeAware = defineConfig((blueprint) => {
  blueprint.add('stone.router.middleware', [{ module: readsTheRoute, priority: 5 }])
})
`

const RAW_DECL = `
import { AdapterMiddleware } from '@stone-js/core'

// Runs on the raw platform context, outside the kernel. For platform-level
// concerns only (raw timing, low-level headers); use kernel middleware otherwise.
@AdapterMiddleware()
export class RawTiming {
  handle (context, next) {
    return next(context)
  }
}
`

const RAW_IMP = `
import { defineAdapterMiddleware } from '@stone-js/core'

// Runs on the raw platform context, outside the kernel. For platform-level
// concerns only (raw timing, low-level headers); use kernel middleware otherwise.
export const rawTiming = defineAdapterMiddleware((context, next) => next(context))
`

/**
 * Middleware: registering.
 */
@Page(PATH, { layout: 'docs' })
export class Registering implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Registering middleware',
      description: 'Attach middleware globally, per route, or per group; control order with priority; alias it; and opt routes out.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Middleware' title='Registering middleware' />
        <Lead>
          The same pipe can run for the whole app, for one group, or for a single route. Where you
          attach it decides its scope; a couple of options decide its order and let routes opt out.
        </Lead>

        <H2>Scopes</H2>
        <PropsTable nameHeader='Scope' rows={[
          { name: 'Global', type: 'kernel', desc: 'Runs for every event. Mark the middleware global, or add it with defineMiddleware: both land on stone.kernel.middleware.' },
          { name: 'Group', type: 'controller / children', desc: "In a controller's or group's middleware array; runs for its routes." },
          { name: 'Route', type: 'per route', desc: "In a route's middleware array; runs for that route only." }
        ]} />
        <CodeTabs file='app/middleware/RequestId.ts' decl={DECL} imp={IMP} />

        <H3>Per route and per group</H3>
        <Code file='app/Tasks.ts'>{`@EventHandler('/tasks', { middleware: [requireAuth()] })   // whole controller
export class TaskController {
  @Post('/', { middleware: [validate({ body: NewTask })] })  // one route, in addition
  create (event) { /* ... */ }
}`}</Code>

        <H2>Order, priority and opting out</H2>
        <ul>
          <li><strong>Order</strong>: global first, then group, then route; within a list, top to bottom.</li>
          <li><strong>Priority</strong>: give a middleware a <code>priority</code> to move it earlier or later among its peers.</li>
          <li><strong>Alias</strong>: register a middleware under an <code>alias</code> and refer to it by name where that reads better.</li>
          <li><strong>Opt out</strong>: a route can drop an inherited middleware with <code>excludeMiddleware</code>, <strong>by reference</strong>: it names the very function (or class) that was attached.</li>
        </ul>
        <CodeTabs file='app/Tasks.ts' decl={EXCLUDE_DECL} imp={EXCLUDE_IMP} />
        <Callout kind='important' title='A factory call builds a new function each time'>
          <code>requireAuth()</code> returns a new guard on every call, so
          {' '}<code>excludeMiddleware: [requireAuth]</code> names the factory, not the guard the group
          holds, and drops nothing: the route stays guarded, silently. Keep the instance in a
          constant and name it in both places, as above.
        </Callout>

        <PropsTable rows={[
          { name: 'layer', type: "'app' | 'kernel' | 'router'", default: "'app'", desc: "Which pipeline it belongs to. Kernel and router run for events, and only the router layer runs with a route matched. The default, 'app', does not run on events: set global or layer: 'kernel'." },
          { name: 'global', type: 'boolean', default: 'false', desc: 'Register as kernel-wide middleware, the pipeline every event goes through. The same thing as layer: kernel.' },
          { name: 'priority', type: 'number', desc: 'Execution order among peers (lower runs earlier).' },
          { name: 'alias', type: 'string | string[]', desc: 'Name(s) to reference the middleware by.' },
          { name: 'params', type: 'unknown[]', desc: 'Arguments passed to the middleware.' }
        ]} />

        <Callout kind='note' title='Guards before transforms'>
          Order matters: authenticate before you authorize, authorize before you validate, validate
          before the handler. Priority is the lever when the default order is not enough.
        </Callout>

        <H2>When the middleware needs the route</H2>
        <p>
          Kernel middleware runs before a route has been matched, so it cannot read one. A middleware
          whose whole job is to read what a route declares, a permission, a resource, a contract, needs
          the layer that runs after matching:
        </p>
        <CodeTabs file='app/middleware/readsTheRoute.ts' decl={ROUTE_AWARE_DECL} imp={ROUTE_AWARE_IMP} />
        <Callout kind='note' title='Both ways say the same things'>
          A module is activated by its decorator or by its blueprint, and neither one can do something
          the other cannot. <code>layer</code> is what makes that true for the router layer: it used to
          be reachable from a blueprint only, so a route-aware middleware could not be declared where
          it was written.
        </Callout>

        <H2>Two layers: kernel and adapter</H2>
        <p>
          Almost all middleware is <strong>kernel middleware</strong>: it runs on the normalised
          <code> IncomingEvent</code>, inside the per-event container, everything on this page so far.
          There is also a rarer <strong>adapter middleware</strong> that runs at the integration edge,
          on the platform's raw cause and response, before the kernel builds the event.
        </p>
        <CodeTabs file='app/middleware/rawTiming.ts' decl={RAW_DECL} imp={RAW_IMP} />
        <Callout kind='important' title='Reach for kernel middleware first'>
          If your middleware reads the event or resolves services, it is kernel middleware, the
          default. Adapter middleware only makes sense for concerns that must touch the platform's raw
          request or response before normalisation; most apps never need it.
        </Callout>

        <SeeAlso links={[
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Terminating middleware', path: '/docs/middleware/terminating' },
          { title: 'Adapters', path: '/docs/foundations/adapters' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

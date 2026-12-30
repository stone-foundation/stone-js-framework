---
name: stone-js-routing
description: Covers routing in Stone.js with @stone-js/router, @EventHandler groups, the verb decorators (@Get, @Post, @Match, @Any), route options (name, rules, defaults, bindings, middleware, domain, response, redirect), parameters and where each can be read (getParam, router.findParam), named routes and URL generation, @Page for views with its options (name, layout, authz), key routing for non-HTTP events (@KeyRouting, @OnKey, extractor), the imperative defineRoutes form, and why Route.path is the request path. Load when adding or changing a route, when a route answers 404 or 405 unexpectedly, or when a parameter reads undefined.
---

# Routing

`@stone-js/router` is one router for Node, the browser, SSR and native. Enable it with `@Routing()`
on the application, and put routes on **handler classes**. The `stone-js` skill explains the model;
the `stone-js-handlers-and-events` skill covers what a handler is and how it is built.

## Routes live on an `@EventHandler` class

A verb decorator only registers a route when its class is an `@EventHandler` (alias `@Controller`).
The class carries the shared path prefix. A route decorator on the application class, or on a class
without `@EventHandler`, registers nothing and the request answers `404`.

```ts recipe=routing-basics
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post, Route, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}

@EventHandler('/tasks')
export class TaskController {
  private readonly router: { generate: (target: object) => string }

  constructor ({ router }: { router: { generate: (target: object) => string } }) {
    this.router = router
  }

  @Get('/', { name: 'tasks.list' })
  list () {
    return { link: this.router.generate({ name: 'tasks.show', params: { id: 7 }, query: { ref: 'mail' } }) }
  }

  @Get('/:id', { name: 'tasks.show', rules: { id: /\d+/ } })
  show (event: IncomingHttpEvent) {
    const route = event.getRoute() as unknown as Route<IncomingHttpEvent>
    return {
      id: event.getParam<string>('id'), // always a string
      requestPath: route.path, // the path of THIS request
      pattern: route.getOption<string>('path') // the declared pattern
    }
  }

  @Get('/page/:n?', { defaults: { n: '1' } })
  page (event: IncomingHttpEvent) {
    return { page: Number(event.getParam<string>('n')) }
  }

  @Get('/files/:path*')
  file (event: IncomingHttpEvent) {
    return { path: event.getParam<string>('path') }
  }

  @Post('/', { response: { status: 201 } })
  create (event: IncomingHttpEvent) {
    return event.getBody()
  }
}
```

The mistake to avoid, and its symptom (`RouteNotFoundError: Route /hello could not be found.`, status `404`):

```ts recipe=routing-forgotten-handler
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'forgotten' })
export class Application {
  @Get('/hello') // this class is not an @EventHandler: the route is never registered
  hello () {
    return 'hi'
  }
}
```

- Verbs: `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Options`, `@Any` (every method),
  `@Match(path, { methods: ['GET', 'HEAD'] })`.
- The class prefix and the method path are joined: `@EventHandler('/tasks')` + `@Get('/:id')` is
  `/tasks/:id`.
- A handler returns a plain value. The framework builds the response. State the status with the
  `response` option (`{ type?, status?, headers? }`), or return a response helper from `http-core`.
- A path that exists for another method answers `405 Method Not Allowed`, not `404`.

## Parameters

| Pattern | Meaning |
|---|---|
| `:id` | one required segment |
| `:id?` | optional; add `defaults: { id: '1' }` for a value. Without a default it reads `undefined` |
| `:path*` | the rest of the path, slashes included (`a/b/c.txt`); zero or more |
| `:path+` | the rest of the path, at least one segment |

`rules: { id: /\d+/ }` (or a string pattern) makes a route match only when the segment fits; otherwise
the router moves on to the next candidate, and answers `404` if none fits. Parameters and defaults are
strings: convert at the edge (`Number(...)`).

**Read a parameter with `event.getParam('id')`**, which answers what the route captured. Do not use
`event.get('id')` for it: `get` finds a field named `id` in the params, then the body, then the query,
so `/tasks?id=1` satisfies it. Never `event.get('params').id`: there is no field named `params`.

Where a parameter can be read:

| Where | Read it with |
|---|---|
| a handler | `event.getParam('id')` (the model when the route binds the parameter, the string otherwise) |
| a route middleware (after the route is matched) | `event.getParam('id')`, the raw string |
| a kernel (global) middleware, a policy, anything before routing | `await router.findParam(event, 'id')` |

A kernel middleware runs **before** a route is matched, so `event.getRoute()` and `event.getParam` are
`undefined` there. `router.findParam(event, name, fallback?)` matches the route for you, reads the
value the URL carried, looks nothing up, and answers the fallback when no route matches.

```ts recipe=routing-find-param
import { Middleware, NextMiddleware, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'orgs' })
export class Application {}

@Middleware({ alias: 'orgScope', global: true })
export class OrgScope {
  private readonly router: { findParam: (event: IncomingHttpEvent, name: string) => Promise<string | undefined> }

  constructor ({ router }: { router: OrgScope['router'] }) {
    this.router = router
  }

  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) {
    event.setMetadataValue('org', await this.router.findParam(event, 'orgCode'))
    event.setMetadataValue('paramBeforeRouting', event.getParam('orgCode') ?? null)
    return await next(event)
  }
}

@EventHandler('/orgs/:orgCode')
export class OrgController {
  @Get('/tasks')
  tasks (event: IncomingHttpEvent) {
    return { org: event.metadata.org, paramBeforeRouting: event.metadata.paramBeforeRouting, param: event.getParam('orgCode') }
  }
}
```

A route that binds a parameter to a model (`bindings: { user: (key, value, container) => model }`)
delivers the model to the handler through `event.getParam('user')`. The lookup runs once, after the
route middleware, so a middleware or policy reads the raw string.

## Names and URLs

Give a route a `name` and build its URL from the name: `router.generate({ name, params, query })`
answers `/tasks/7?ref=mail`. `router` is injected like a service. Keep names stable when paths change.

## Route options, group options

Every verb decorator and every `defineRoutes` entry takes the same options. A group
(`@EventHandler(path, options)`) takes them too and passes them to its routes.

| Option | Effect |
|---|---|
| `name` | stable name for `router.generate` and links |
| `rules`, `defaults`, `bindings` | parameter patterns, default values, model binding |
| `middleware` | middleware for this route, by class, alias or function (see `stone-js-handlers-and-events`) |
| `domain` | host constraint (`'api.example.com'`); the same path on another host answers `404` |
| `response` | `{ type, status, headers }` of a successful answer |
| `redirect` | answer a redirect instead of calling a handler (`302` by default) |
| `auth`, `authz`, `validation`, `rateLimit`, `resource`, `contract` | added by the module of that name when it is enabled (see the `stone-js-auth` and `stone-js-validation-and-errors` skills) |

```ts recipe=routing-groups
import { StoneApp, Middleware, NextMiddleware } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'groups' })
export class Application {}

@Middleware({ alias: 'staffOnly' })
export class StaffOnly {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) {
    event.setMetadataValue('staff', true)
    return await next(event)
  }
}

// Every route of the group runs the group's middleware, then its own.
@EventHandler('/admin', { middleware: ['staffOnly'] })
export class AdminController {
  @Get('/stats')
  stats (event: IncomingHttpEvent) {
    return { staff: event.metadata.staff }
  }
}

// A group can be tied to a host.
@EventHandler('/', { domain: 'api.example.com' })
export class ApiController {
  @Get('/who')
  who (event: IncomingHttpEvent) {
    return { host: event.host }
  }
}
```

## `Route.path` is the request path

`route.path` (from `event.getRoute()`) answers the path of the **request** (`/tasks/42`), not the pattern. Read the
pattern with `route.getOption('path')` (`/tasks/:id`). Code that compares `route.path` to a declared
pattern never matches.

## Pages (views)

A page is a class, not a method: `@Page(path, options)` from `@stone-js/use-react` (the `stone-js-react`
skill covers rendering). It takes every route option above plus `layout` (the name of a
`@PageLayout`) and `headers`. `name`, `rules`, `middleware` and `authz` behave as on any route.

```tsx
@Page('/orgs/:orgCode/tasks', { name: 'org.tasks', layout: 'bare', authz: 'org.member' })
export class OrgTasksPage implements IPage<ReactIncomingEvent> {
  handle (event: ReactIncomingEvent) { return { orgCode: event.getParam<string>('orgCode', '') } }
  head () { return { title: 'Tasks' } }
  render ({ data }: { data: { orgCode: string } }) { return <h1>{data.orgCode}</h1> }
}
```

`handle` loads the data before `render`; `head` returns title, description, canonical and metas.
Views are lazy by default (`stone.builder.lazy`). A `@Page` in a router-only service is the method
decorator of `@stone-js/router`, a plain `@Get` for HTML: do not mix the two imports.

## Key routing: events with no URL

A bus message, a socket frame or a queue record has a key, not a path. `@KeyRouting()` replaces
`@Routing()` (the two are mutually exclusive) and routes by a key read from the raw event, which the
adapter keeps as `event.metadata`.

```ts recipe=routing-key
import { IncomingEvent, StoneApp } from '@stone-js/core'
import { KeyHandler, KeyRouting, OnKey } from '@stone-js/router'

@KeyRouting({
  // The raw event is event.metadata, here { type, data }. The default reads metadata['detail-type'].
  extractor: (event: IncomingEvent) => ({ key: event.metadata.type, payload: event.metadata.data }),
  strict: true
})
@StoneApp({ name: 'consumer' })
export class Application {}

@KeyHandler()
export class OrderHandlers {
  @OnKey('order.cancelled')
  async cancelled (payload: { orderId: number }, event: IncomingEvent) {
    return { cancelled: payload.orderId, type: event.metadata.type }
  }
}
```

- A handler receives `(payload, event)`; what it returns is the response.
- Without `strict`, an unknown or missing key calls nothing and succeeds with an empty response. With
  `strict: true` it throws `KeyRoutingError`, so the platform sees a failed invocation.
- Read the raw event as **`event.metadata`**. `event.get('metadata')` is the field named `metadata`
  inside the metadata, which no adapter sets: an extractor written with it finds no key, and the event
  silently reaches no handler.
- Write the options key by key (`stone.keyRouting.extractor`, `stone.keyRouting.strict`). Setting the
  whole object `blueprint.set('stone.keyRouting', {...})` replaces the handlers too (see the
  `stone-js-config` skill).

## The imperative form

`defineRoutes` takes pairs `[module, options]` and definition objects `{ path, method, handler }`. The
kind of the module is **never inferred**: a class needs `isClass: true` (and `action`, `'handle'` by
default), a factory needs `isFactory: true`, a function needs nothing. A class without the flag answers
`500` at the first request; a factory without it is called as the handler and answers an empty `200`.
A group's `children` are definition objects (`handler: defineEventHandler(module, options)`), never
pairs: a pair inside `children` is never routed.

```js recipe=routing-imperative
import { defineStoneApp } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineEventHandler, defineRoutes, routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'imperative' }, [routerBlueprint, nodeHttpAdapterBlueprint])

class ReportController {
  show (event) { return { report: event.getParam('id') } }
}

const hello = (event) => ({ hello: event.getParam('name', 'world') })
const stats = ({ router }) => () => ({ hasRouter: typeof router.generate === 'function' })

export const routes = defineRoutes([
  [hello, { path: '/hello/:name?', method: 'GET' }],
  [stats, { path: '/stats', method: 'GET', isFactory: true }],
  [ReportController, { path: '/reports/:id', method: 'GET', action: 'show', isClass: true }],
  {
    path: '/v1',
    children: [
      { path: '/ping', method: 'GET', handler: defineEventHandler(() => 'pong') }
    ]
  }
])
```

## Verify

After a change, call the `stone_routes` MCP tool to see the resolved table (path, methods, name,
handler, middleware). When a route answers `404`, check in this order: the class has `@EventHandler`;
the module is exported from a file under `app/`; the `rules` fit; the `domain` matches; the module of
an imperative route has its `isClass` or `isFactory` flag.

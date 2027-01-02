import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import { authorize, type CanInput } from '@stone-js/authz'

/**
 * The `authz` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/authz` is what loads it.
 */

const handler = (): object => ({})

// What the documentation shows compiles: an ability, the name of a policy, or a chain of either.
export const ability: RouteDefinition = { path: '/tasks', method: 'POST', handler, authz: { action: 'create', subject: 'Task' } }
export const onAField: RouteDefinition = { path: '/tasks/:id', method: 'PATCH', handler, authz: { action: 'update', subject: 'Task', field: 'title' } }
export const aPolicy: RouteDefinition = { path: '/admin', handler, authz: 'platform.operate' }
export const aChain: RouteDefinition = { path: '/admin', handler, authz: ['policy.parent', 'platform.operate'] }
export const aMixedChain: RouteDefinition = { path: '/tasks', handler, authz: [{ action: 'read', subject: 'Task' }, 'tenant.member'] }
export const nothingRequired: RouteDefinition = { path: '/health', handler, authz: undefined }
const requirement: CanInput = 'platform.operate'
export const reused: RouteDefinition = { path: '/admin', handler, authz: requirement }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/tasks', method: 'POST', authz: { action: 'create', subject: 'Task' } })
export const imperativeMany = defineRoutes([
  { path: '/admin', method: 'GET', handler, authz: 'platform.operate' },
  [handler, { path: '/tasks', method: 'POST', authz: ['policy.parent'] }]
])
export const declared = Routing({ definitions: [{ path: '/admin', method: 'GET', handler, authz: 'platform.operate' }] })
export const onMethod = Get('/admin', { authz: 'platform.operate' })
export const onMethodToo = Post('/tasks', { authz: { action: 'create', subject: 'Task' } })
export const onGroup: RouteDefinition = { path: '/admin', authz: 'policy.parent', children: [{ path: '/name', handler, authz: 'platform.operate' }] }

// What is not an ability, a policy name or a chain of them is refused, where it used to be accepted without a word.
// @ts-expect-error an ability names its subject as well as its action
export const withoutSubject: RouteDefinition = { path: '/tasks', handler, authz: { action: 'create' } }
// @ts-expect-error `true` is not a rule
export const aBoolean: RouteDefinition = { path: '/tasks', handler, authz: true }
// @ts-expect-error a number is not a rule
export const aNumber: RouteDefinition = { path: '/tasks', handler, authz: 42 }
// @ts-expect-error one of a chain is not a rule
export const oneBadLink: RouteDefinition = { path: '/tasks', handler, authz: ['policy.parent', 7] }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoute(handler, { path: '/tasks', method: 'POST', authz: 42 })
// @ts-expect-error and in a list of definitions
export const manyNumbers = defineRoutes([{ path: '/tasks', handler, authz: 42 }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredNumber = Routing({ definitions: [{ path: '/tasks', handler, authz: 42 }] })
// @ts-expect-error and on a child of a group
export const childNumber: RouteDefinition = { path: '/admin', children: [{ path: '/name', handler, authz: 42 }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/tasks', handler, rateLimit: 'anything goes without its module', contract: false }
export const ownKeys: RouteDefinition = { path: '/tasks', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error an ability names its subject as well as its action, in a method decorator
export const badOnMethod = Get('/notes', { authz: { action: 'create' } })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { authz: 42 })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { authz: { action: 'create' } })

// The guard of this package is route middleware: on a route written with `defineRoutes` or `defineRoute`,
// as on a decorator. The route's middleware used to be typed for the route's own event and for `unknown`,
// which refused a `FunctionalMiddleware<IncomingEvent, OutgoingResponse>`.
export const guardedMany = defineRoutes([{ path: '/tasks/:id', method: 'DELETE', handler, middleware: [authorize('delete', 'Task')] }])
export const guardedOne = defineRoute(handler, { path: '/tasks/:id', method: 'DELETE', middleware: [authorize('delete', 'Task')] })
export const guardedDecorator = Get('/tasks/:id', { middleware: [authorize('read', 'Task')] })

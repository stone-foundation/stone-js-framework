import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import { requireAuth, requireScopes, type ProtectInput } from '@stone-js/auth'

/**
 * The `auth` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/auth` is what loads it.
 */

const handler = (): object => ({})

// What the documentation shows compiles: authentication alone, one scope, or several that all apply.
export const authenticated: RouteDefinition = { path: '/me', method: 'GET', handler, auth: true }
export const oneScope: RouteDefinition = { path: '/tasks', method: 'POST', handler, auth: 'tasks:write' }
export const severalScopes: RouteDefinition = { path: '/tasks', method: 'DELETE', handler, auth: ['tasks:write', 'tasks:delete'] }
export const nothingRequired: RouteDefinition = { path: '/health', handler, auth: undefined }
const requirement: ProtectInput = 'tasks:write'
export const reused: RouteDefinition = { path: '/tasks', handler, auth: requirement }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/me', method: 'GET', auth: true })
export const imperativeMany = defineRoutes([
  { path: '/me', method: 'GET', handler, auth: true },
  [handler, { path: '/tasks', method: 'POST', auth: ['tasks:write'] }]
])
export const declared = Routing({ definitions: [{ path: '/me', method: 'GET', handler, auth: true }] })
export const onMethod = Get('/me', { auth: true })
export const onMethodToo = Post('/tasks', { auth: 'tasks:write' })
export const onGroup: RouteDefinition = { path: '/admin', auth: 'admin', children: [{ path: '/users', handler, auth: ['admin', 'users:read'] }] }

// What is not a requirement is refused, where it used to be accepted without a word.
// @ts-expect-error `false` is not "public": the route would demand a scope called `false`
export const aFalse: RouteDefinition = { path: '/health', handler, auth: false }
// @ts-expect-error a number is not a scope
export const aNumber: RouteDefinition = { path: '/me', handler, auth: 42 }
// @ts-expect-error a scope is a string, and several are a list of strings
export const anObject: RouteDefinition = { path: '/me', handler, auth: { scope: 'tasks:write' } }
// @ts-expect-error every scope in a list is a string
export const aListOfNumbers: RouteDefinition = { path: '/me', handler, auth: [1, 2] }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoute(handler, { path: '/me', method: 'GET', auth: 42 })
// @ts-expect-error and in a list of definitions
export const manyNumbers = defineRoutes([{ path: '/me', handler, auth: 42 }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredNumber = Routing({ definitions: [{ path: '/me', handler, auth: 42 }] })
// @ts-expect-error and on a child of a group
export const childNumber: RouteDefinition = { path: '/admin', children: [{ path: '/users', handler, auth: 42 }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/me', handler, rateLimit: 'anything goes without its module', contract: false }
export const ownKeys: RouteDefinition = { path: '/me', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error `false` is not a scope, in a method decorator
export const badOnMethod = Get('/notes', { auth: false })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { auth: 42 })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { auth: false })

// The guards of this package are route middleware: on a route written with `defineRoutes` or `defineRoute`,
// as on a decorator. The route's middleware used to be typed for the route's own event and for `unknown`,
// which refused a `FunctionalMiddleware<IncomingEvent, OutgoingResponse>`.
const signedIn = requireAuth()
export const guardedMany = defineRoutes([
  { path: '/me', method: 'GET', handler, middleware: [signedIn] },
  { path: '/tasks', middleware: [signedIn], children: [{ path: '/', method: 'POST', handler, middleware: [requireScopes('tasks:write')] }, { path: '/public', handler, excludeMiddleware: [signedIn] }] }
])
export const guardedOne = defineRoute(handler, { path: '/me', method: 'GET', middleware: [requireAuth(), requireScopes('me:read')] })
export const guardedPair = defineRoutes([[handler, { path: '/me', method: 'GET', middleware: [signedIn] }]])
export const guardedDecorator = Get('/me', { middleware: [signedIn] })

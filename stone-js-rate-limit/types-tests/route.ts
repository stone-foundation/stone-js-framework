import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import type { RateLimitRule } from '@stone-js/rate-limit'

/**
 * The `rateLimit` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/rate-limit` is what loads it.
 */

const handler = (): object => ({})

// What the documentation shows compiles, written as a route definition.
export const bySubject: RouteDefinition = { path: '/auth/code', method: 'POST', handler, rateLimit: { max: 3, window: 900, by: 'email' } }
export const byAddress: RouteDefinition = { path: '/notes', method: 'GET', handler, rateLimit: { max: 20, window: 60, by: 'address' } }
export const byResolver: RouteDefinition = { path: '/login', method: 'POST', handler, rateLimit: { max: 3, window: 900, by: (event) => event.getHeader('x-account') } }
export const several: RouteDefinition = { path: '/notes', method: 'POST', handler, rateLimit: [{ max: 5, window: 60, by: 'user' }, { max: 100, window: 3600, by: 'address' }] }
export const everyOption: RouteDefinition = { path: '/notes', handler, rateLimit: { max: 1, window: 60, by: 'user', backstop: false, scope: 'writes', limiter: 'strict' } }
export const noRule: RouteDefinition = { path: '/notes', handler, rateLimit: undefined }

// A group states a budget, its children their own.
export const group: RouteDefinition = {
  path: '/api',
  rateLimit: { max: 100, window: 60, by: 'address', scope: 'api' },
  children: [{ path: '/notes', method: 'GET', handler, rateLimit: { max: 5, window: 60, by: 'address' } }]
}

// A rule is one value wherever it is written.
const rule: RateLimitRule = { max: 3, window: 900, by: 'email' }
export const reused: RouteDefinition = { path: '/auth/code', handler, rateLimit: rule }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/auth/code', method: 'POST', rateLimit: rule })
export const imperativeMany = defineRoutes([
  { path: '/notes', method: 'GET', handler, rateLimit: rule },
  [handler, { path: '/notes', method: 'POST', rateLimit: rule }]
])
export const declared = Routing({ definitions: [{ path: '/notes', method: 'GET', handler, rateLimit: rule }] })
export const onMethod = Get('/notes', { rateLimit: rule })
export const onMethodToo = Post('/notes', { rateLimit: [rule, rule] })

// What is not a rule is refused, where it used to be accepted without a word.
// @ts-expect-error a rule needs `by`: this module exists to argue against throttling by address alone
export const withoutBy: RouteDefinition = { path: '/notes', method: 'POST', handler, rateLimit: { max: 5, window: 60 } }
// @ts-expect-error not a rule at all
export const notARule: RouteDefinition = { path: '/notes', method: 'GET', handler, rateLimit: { maxx: 'beaucoup', by: 42 } }
// @ts-expect-error the window is a number of seconds
export const windowAsText: RouteDefinition = { path: '/notes', handler, rateLimit: { max: 5, window: '60', by: 'user' } }
// @ts-expect-error one of several rules is not a rule
export const oneBadRule: RouteDefinition = { path: '/notes', handler, rateLimit: [rule, { max: 5, window: 60 }] }
// @ts-expect-error the same check in the imperative form
export const imperativeWithoutBy = defineRoute(handler, { path: '/notes', method: 'POST', rateLimit: { max: 5, window: 60 } })
// @ts-expect-error and in a list of definitions
export const manyWithoutBy = defineRoutes([{ path: '/notes', handler, rateLimit: { max: 5, window: 60 } }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredWithoutBy = Routing({ definitions: [{ path: '/notes', handler, rateLimit: { max: 5, window: 60 } }] })
// @ts-expect-error and on a child of a group
export const childWithoutBy: RouteDefinition = { path: '/api', children: [{ path: '/notes', handler, rateLimit: { max: 5, window: 60 } }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/notes', handler, validation: 'anything goes without its module', contract: false }
export const ownKeys: RouteDefinition = { path: '/notes', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error a rule needs `by`, in a method decorator
export const badOnMethod = Get('/notes', { rateLimit: { max: 5, window: 60 } })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { rateLimit: { maxx: 'beaucoup', by: 42 } })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { rateLimit: { max: 5, window: 60 } })

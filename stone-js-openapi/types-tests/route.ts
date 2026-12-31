import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import type { OpenApiOperation } from '@stone-js/openapi'

/**
 * The `contract` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/openapi` is what loads it.
 *
 * The key is `contract`, not `openapi`: a route describes itself, and OpenAPI is one way of rendering
 * that description. A route that says `openapi: { ... }` is not read by anything.
 */

const handler = (): object => ({})

// What the documentation shows compiles: what the route says about itself, or `false` to leave it out.
export const described: RouteDefinition = { path: '/tasks', method: 'GET', handler, contract: { summary: 'List tasks', tags: ['tasks'] } }
export const internal: RouteDefinition = { path: '/internal/metrics', method: 'GET', handler, contract: false }
export const stated: RouteDefinition = {
  path: '/tasks',
  method: 'POST',
  handler,
  contract: {
    summary: 'Create a task',
    operationId: 'createTask',
    request: { body: { type: 'object', properties: { title: { type: 'string' } } } },
    responses: { 201: { description: 'Created' } },
    parameters: [{ name: 'view', in: 'query' }]
  }
}
export const derivedOnly: RouteDefinition = { path: '/tasks', handler, contract: undefined }
const operation: OpenApiOperation = { summary: 'List tasks' }
export const reused: RouteDefinition = { path: '/tasks', handler, contract: operation }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/tasks', method: 'GET', contract: operation })
export const imperativeMany = defineRoutes([
  { path: '/tasks', method: 'GET', handler, contract: operation },
  [handler, { path: '/internal', method: 'GET', contract: false }]
])
export const declared = Routing({ definitions: [{ path: '/tasks', method: 'GET', handler, contract: operation }] })
export const onMethod = Get('/tasks', { contract: { summary: 'List tasks' } })
export const onMethodToo = Post('/internal', { contract: false })
export const onChild: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, contract: operation }] }

// What is not a description is refused, where it used to be accepted without a word.
// @ts-expect-error `true` is not a description: leave it out to derive one, or say `false` to hide the route
export const aTrue: RouteDefinition = { path: '/tasks', handler, contract: true }
// @ts-expect-error a summary is not the whole description
export const aString: RouteDefinition = { path: '/tasks', handler, contract: 'List tasks' }
// @ts-expect-error a summary is a string
export const aSummaryThatIsNotText: RouteDefinition = { path: '/tasks', handler, contract: { summary: 42 } }
// @ts-expect-error tags are a list of strings
export const tagsAsText: RouteDefinition = { path: '/tasks', handler, contract: { tags: 'tasks' } }
// @ts-expect-error not a field of an operation
export const notAField: RouteDefinition = { path: '/tasks', handler, contract: { sumary: 'List tasks' } }
// @ts-expect-error the same check in the imperative form
export const imperativeString = defineRoute(handler, { path: '/tasks', method: 'GET', contract: 'List tasks' })
// @ts-expect-error and in a list of definitions
export const manyStrings = defineRoutes([{ path: '/tasks', handler, contract: 'List tasks' }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredString = Routing({ definitions: [{ path: '/tasks', handler, contract: 'List tasks' }] })
// @ts-expect-error and on a child of a group
export const childString: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, contract: 'List tasks' }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/tasks', handler, rateLimit: 'anything goes without its module', validation: 7 }
export const ownKeys: RouteDefinition = { path: '/tasks', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error `true` is not a description, in a method decorator
export const badOnMethod = Get('/notes', { contract: true })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { contract: { summary: 42 } })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { contract: true })

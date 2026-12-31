import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import type { McpInput } from '@stone-js/mcp'

/**
 * The `mcp` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/mcp` is what loads it.
 */

const handler = (): object => ({})

// What the documentation shows compiles: the name alone, or the long form.
export const byName: RouteDefinition = { path: '/notes', method: 'POST', handler, mcp: 'create-note' }
export const longForm: RouteDefinition = {
  path: '/notes',
  method: 'POST',
  handler,
  mcp: { name: 'create-note', description: 'Create a note for the signed-in user.', annotations: { destructiveHint: false } }
}
export const withSchemas: RouteDefinition = {
  path: '/notes',
  handler,
  mcp: { inputSchema: { type: 'object' }, outputSchema: { type: 'object', properties: { id: { type: 'string' } } } }
}
export const notATool: RouteDefinition = { path: '/notes', handler, mcp: undefined }
const declaration: McpInput = 'create-note'
export const reused: RouteDefinition = { path: '/notes', handler, mcp: declaration }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/notes', method: 'POST', mcp: 'create-note' })
export const imperativeMany = defineRoutes([
  { path: '/notes', method: 'GET', handler, mcp: 'list-notes' },
  [handler, { path: '/notes', method: 'POST', mcp: { name: 'create-note' } }]
])
export const declared = Routing({ definitions: [{ path: '/notes', method: 'POST', handler, mcp: 'create-note' }] })
export const onMethod = Post('/notes', { mcp: 'create-note' })
export const onMethodToo = Get('/notes', { mcp: { description: 'List the notes.' } })
export const onChild: RouteDefinition = { path: '/api', children: [{ path: '/notes', handler, mcp: 'create-note' }] }

// What is not a tool declaration is refused, where it used to be accepted without a word.
// @ts-expect-error `true` is not a declaration: name the tool, or leave the route out
export const aBoolean: RouteDefinition = { path: '/notes', handler, mcp: true }
// @ts-expect-error a number is not a tool name
export const aNumber: RouteDefinition = { path: '/notes', handler, mcp: 42 }
// @ts-expect-error a name is a string
export const aNameThatIsNotText: RouteDefinition = { path: '/notes', handler, mcp: { name: 7 } }
// @ts-expect-error not a field of a tool
export const notAField: RouteDefinition = { path: '/notes', handler, mcp: { nmae: 'create-note' } }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoute(handler, { path: '/notes', method: 'POST', mcp: 42 })
// @ts-expect-error and in a list of definitions
export const manyNumbers = defineRoutes([{ path: '/notes', handler, mcp: 42 }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredNumber = Routing({ definitions: [{ path: '/notes', handler, mcp: 42 }] })
// @ts-expect-error and on a child of a group
export const childNumber: RouteDefinition = { path: '/api', children: [{ path: '/notes', handler, mcp: 42 }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/notes', handler, rateLimit: 'anything goes without its module', validation: 7 }
export const ownKeys: RouteDefinition = { path: '/notes', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error `true` is not a declaration, in a method decorator
export const badOnMethod = Get('/notes', { mcp: true })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { mcp: { name: 7 } })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { mcp: true })

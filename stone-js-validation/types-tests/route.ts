import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import { validate, type NativeSchema, type StandardSchemaV1, type ZodLikeSchema } from '@stone-js/validation'

/**
 * The `validation` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/validation` is what loads it.
 */

const handler = (): object => ({})

// A schema of each engine this package speaks, written structurally so no engine is needed to test.
const zodLike: ZodLikeSchema = { safeParse: (data) => ({ success: true, data }) }
const native: NativeSchema = { validate: (data) => ({ success: true, value: data }) }
const standard: StandardSchemaV1 = { '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) } }

// What the documentation shows compiles: a schema means the body, a map names its sources, a string
// names what was registered under `stone.validation.schemas`.
export const oneSchema: RouteDefinition = { path: '/tasks', method: 'POST', handler, validation: zodLike }
export const everyEngine: RouteDefinition[] = [zodLike, native, standard].map((validation) => ({ path: '/tasks', handler, validation }))
export const bySource: RouteDefinition = { path: '/tasks', method: 'GET', handler, validation: { query: zodLike, params: native } }
export const byName: RouteDefinition = { path: '/tasks', method: 'GET', handler, validation: 'listQuery' }
export const noRule: RouteDefinition = { path: '/tasks', handler, validation: undefined }

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/tasks', method: 'POST', validation: zodLike })
export const imperativeMany = defineRoutes([
  { path: '/tasks', method: 'GET', handler, validation: { query: zodLike } },
  [handler, { path: '/tasks', method: 'POST', validation: 'createTask' }]
])
export const declared = Routing({ definitions: [{ path: '/tasks', method: 'POST', handler, validation: zodLike }] })
export const onMethod = Post('/tasks', { validation: zodLike })
export const onMethodToo = Get('/tasks', { validation: { query: zodLike } })
export const onChild: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, validation: 'listQuery' }] }

// What is not a schema, a map of schemas or a name is refused, where it used to be accepted without a word.
// @ts-expect-error a number is not a schema
export const aNumber: RouteDefinition = { path: '/tasks', method: 'POST', handler, validation: 42 }
// @ts-expect-error a boolean is not a schema
export const aBoolean: RouteDefinition = { path: '/tasks', method: 'POST', handler, validation: true }
// @ts-expect-error a source is validated by a schema, not by a name
export const aSourceByName: RouteDefinition = { path: '/tasks', handler, validation: { body: 'createTask' } }
// @ts-expect-error a map is a map of schemas
export const aMapOfNumbers: RouteDefinition = { path: '/tasks', handler, validation: { query: 1, params: 2 } }
// @ts-expect-error a list of schemas is not what a route declares
export const aList: RouteDefinition = { path: '/tasks', handler, validation: [zodLike] }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoute(handler, { path: '/tasks', method: 'POST', validation: 42 })
// @ts-expect-error and in a list of definitions
export const manyNumbers = defineRoutes([{ path: '/tasks', handler, validation: 42 }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredNumber = Routing({ definitions: [{ path: '/tasks', handler, validation: 42 }] })
// @ts-expect-error and on a child of a group
export const childNumber: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, validation: 42 }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/tasks', handler, rateLimit: 'anything goes without its module', contract: false }
export const ownKeys: RouteDefinition = { path: '/tasks', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error a number is not a schema, in a method decorator
export const badOnMethod = Get('/notes', { validation: 42 })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { validation: { body: 'createTask' } })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { validation: 42 })

// The guard of this package is route middleware: on a route written with `defineRoutes` or `defineRoute`,
// as on a decorator. The route's middleware used to be typed for the route's own event and for `unknown`,
// which refuses a `FunctionalMiddleware<IncomingEvent, OutgoingResponse>`.
export const guardedMany = defineRoutes([{ path: '/tasks', method: 'POST', handler, middleware: [validate({ body: zodLike })] }])
export const guardedOne = defineRoute(handler, { path: '/tasks', method: 'POST', middleware: [validate({ body: native })] })
export const guardedDecorator = Post('/tasks', { middleware: [validate({ body: standard })] })

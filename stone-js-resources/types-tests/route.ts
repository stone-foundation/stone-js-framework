import { Controller, defineRoute, defineRoutes, Get, Post, Routing, type RouteDefinition } from '@stone-js/router'
import { ApiResource, defineResource, Resource, Returns, type RouteResource } from '@stone-js/resources'

/**
 * The `resource` key of a route, as an application writes it.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations. The router
 * accepts any key on a route (its type ends in an index signature, so that it names no module), and
 * this package adds the one it reads. Importing anything from `@stone-js/resources` is what loads it.
 */

const handler = (): object => ({})

interface Task { id: number, title: string }

@ApiResource('task')
class TaskResource extends Resource<Task> {
  schema (): unknown { return {} }
}

const instance = new TaskResource()
const imperativeResource = defineResource<Task>({ schema: { validate: () => ({ success: true, value: {} }) } })

// What the documentation shows compiles: a class (which the container resolves), an instance, or the
// name of one registered under `stone.resources.registry`.
export const byClass: RouteDefinition = { path: '/tasks', method: 'GET', handler, resource: TaskResource }
export const byInstance: RouteDefinition = { path: '/tasks', method: 'GET', handler, resource: instance }
export const byDefinition: RouteDefinition = { path: '/tasks', method: 'GET', handler, resource: imperativeResource }
export const byName: RouteDefinition = { path: '/tasks', method: 'GET', handler, resource: 'task' }
export const noResource: RouteDefinition = { path: '/tasks', handler, resource: undefined }
const declaration: RouteResource = TaskResource
export const reused: RouteDefinition = { path: '/tasks', handler, resource: declaration }

// `@Returns` takes the same three, and a class was documented there too.
export const returnsClass = Returns(TaskResource)
export const returnsInstance = Returns(instance)
export const returnsName = Returns('task')

// The three places a route is written.
export const imperative = defineRoute(handler, { path: '/tasks', method: 'GET', resource: TaskResource })
export const imperativeMany = defineRoutes([
  { path: '/tasks', method: 'GET', handler, resource: 'task' },
  [handler, { path: '/tasks', method: 'POST', resource: instance }]
])
export const declared = Routing({ definitions: [{ path: '/tasks', method: 'GET', handler, resource: TaskResource }] })
export const onMethod = Get('/tasks', { resource: TaskResource })
export const onMethodToo = Post('/tasks', { resource: 'task' })
export const onChild: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, resource: TaskResource }] }

// What is not a resource, a class of one or a name is refused, where it used to be accepted without a word.
// @ts-expect-error a number is not a resource
export const aNumber: RouteDefinition = { path: '/tasks', handler, resource: 42 }
// @ts-expect-error `true` is not a resource
export const aBoolean: RouteDefinition = { path: '/tasks', handler, resource: true }
// @ts-expect-error a plain object is not a resource: it has no contract to project through
export const anObject: RouteDefinition = { path: '/tasks', handler, resource: { id: 1, title: 'Write' } }
// @ts-expect-error a function that is not a resource class is not one either
export const aFunction: RouteDefinition = { path: '/tasks', handler, resource: () => 'task' }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoute(handler, { path: '/tasks', method: 'GET', resource: 42 })
// @ts-expect-error and in a list of definitions
export const manyNumbers = defineRoutes([{ path: '/tasks', handler, resource: 42 }])
// @ts-expect-error and in a router's configuration, which is what `@Routing` takes
export const declaredNumber = Routing({ definitions: [{ path: '/tasks', handler, resource: 42 }] })
// @ts-expect-error and on a child of a group
export const childNumber: RouteDefinition = { path: '/api', children: [{ path: '/tasks', handler, resource: 42 }] }

// Every other key stays what it was: a module that is not installed here, and the application's own.
export const otherModule: RouteDefinition = { path: '/tasks', handler, rateLimit: 'anything goes without its module', contract: false }
export const ownKeys: RouteDefinition = { path: '/tasks', handler, tenant: 'acme', audit: { level: 2 } }

// The declarative form is checked like the imperative one: a decorator takes the same keys, and a
// value the route type refuses is refused in `@Get`, `@Post` and `@Controller` as well.
// @ts-expect-error a number is not a resource, in a method decorator
export const badOnMethod = Get('/notes', { resource: 42 })
// @ts-expect-error and in another verb's
export const badOnPost = Post('/notes', { resource: true })
// @ts-expect-error and on the controller that groups the routes
export const badOnController = Controller('/notes', { resource: 42 })

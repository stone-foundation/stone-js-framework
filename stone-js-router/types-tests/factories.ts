import {
  defineRoute,
  defineRoutes,
  defineRouteHandler,
  type DependencyResolver,
  type FactoryEventHandler,
  type IIncomingEvent
} from '@stone-js/router'
import type { IContainer } from '@stone-js/core'

/**
 * A factory handler, as the documentation writes it: the router calls it with its container, and it
 * reads what it needs by name, most often by destructuring.
 *
 * Compiled under `strict`, against the built declarations. The parameter of a factory used to be typed
 * as the container and optional, so a factory that destructured its bindings did not compile
 * (`undefined` had to fit, and the container has no `tasks`), and a factory written in place was given
 * the event as its parameter, because the first overload that fits types it. Only an input changed: a
 * factory that took the container whole is a factory still, and a function handler is still typed with
 * the event.
 */

interface TaskService { list: () => string[] }

// Destructured, annotated with the bindings it reads.
const listTasks = ({ tasks }: { tasks: TaskService }): () => string[] => () => tasks.list()
export const annotated = defineRoutes([[listTasks, { path: '/tasks', method: 'GET', isFactory: true }]])

// Destructured, and written in place (what plain JavaScript does, where nothing is annotated).
export const inPlace = defineRoutes([
  [({ tasks }) => () => tasks.list(), { path: '/tasks', method: 'GET', isFactory: true }]
])
export const inPlaceAnnotated = defineRoutes([
  [({ tasks }: { tasks: TaskService }) => () => tasks.list(), { path: '/tasks', method: 'GET', isFactory: true }]
])

// The same factory in the other two places a route is written.
export const single = defineRoute(listTasks, { path: '/tasks', method: 'GET', isFactory: true })
export const asHandler = defineRouteHandler(listTasks, { isFactory: true })
export const asType: FactoryEventHandler<IIncomingEvent> = listTasks

// What compiled before compiles still: a factory that takes the container whole, or nothing at all.
const anything = (container: unknown): () => unknown => () => container
const wholeResolver = (resolver?: DependencyResolver | IContainer): () => unknown => () => resolver
const requiredResolver = (resolver: DependencyResolver | IContainer | undefined): () => unknown => () => resolver
const noParameter = (): () => unknown => () => 'no container needed'
export const whole = defineRoutes([
  [anything, { path: '/a', isFactory: true }],
  [wholeResolver, { path: '/b', isFactory: true }],
  [requiredResolver, { path: '/c', isFactory: true }],
  [noParameter, { path: '/d', isFactory: true }]
])

// A factory is still called with no argument by the code that holds it typed as one.
export const called = (factory: FactoryEventHandler<IIncomingEvent>): unknown => factory()

// A function handler is still typed with the event, in place or not: the factory overload comes first
// and must not take the parameter of a function pair.
export const functionPair = defineRoutes([
  [(event) => event.pathname, { path: '/pathname', method: 'GET' }]
])
export const functionPairTypedEvent = defineRoutes([
  [(event: IIncomingEvent) => event.method, { path: '/method', method: 'GET' }]
])
defineRoutes([
  // @ts-expect-error the parameter of a function handler is the event, which has no `tasks`
  [({ tasks }) => tasks, { path: '/tasks', method: 'GET' }]
])
defineRoutes([
  // @ts-expect-error and an event has no member that the router never declared
  [(event) => event.notAMember, { path: '/x', method: 'GET' }]
])

// One list may hold both kinds of pair, and plain definitions next to them.
const admin = (): string => 'admin'
export const mixed = defineRoutes([
  [admin, { path: '/admin', method: 'GET', domain: 'admin.example.com' }],
  [listTasks, { path: '/tasks', method: 'GET', isFactory: true }],
  { path: '/health', method: 'GET', handler: admin }
])

// What is not a handler is still refused.
// @ts-expect-error a string is not a handler
defineRoutes([['not a handler', { path: '/x', isFactory: true }]])
// @ts-expect-error and a factory pair needs `isFactory: true`, or it is a function handler
defineRoute(listTasks, { path: '/tasks', method: 'GET' })

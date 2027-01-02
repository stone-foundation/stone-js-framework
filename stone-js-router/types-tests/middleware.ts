import {
  defineRoute,
  defineRoutes,
  defineRouteHandler,
  Get,
  type IIncomingEvent,
  type RouteDefinition
} from '@stone-js/router'
import type { FunctionalMiddleware, IncomingEvent, NextMiddleware, OutgoingResponse } from '@stone-js/core'

/**
 * A middleware on a route, as the guards of the modules are written.
 *
 * Compiled under `strict` and `strictFunctionTypes`, against the built declarations. A guard names the
 * event and the response it was written for, `IncomingEvent` and `OutgoingResponse` for the ones of
 * `@stone-js/auth` and `@stone-js/authz`, and the middleware of a route was typed with the route's own
 * event (`IIncomingEvent`, which is more than an `IncomingEvent`) and with `unknown` for the response.
 * A function is contravariant in its parameters, `next` included, so that route refused the guard, while
 * the same guard on a decorator compiled. Only an input changed: a middleware that compiled before
 * compiles now.
 */

const handler = (): string => 'ok'

// A guard written for the core's event and response, the way the modules write theirs.
const guard: FunctionalMiddleware<IncomingEvent, OutgoingResponse> = async (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>) => await next(event)

export const onADefinition: RouteDefinition = { path: '/tasks', handler, middleware: [guard] }
export const onAGroup: RouteDefinition = { path: '/tasks', middleware: [guard], children: [{ path: '/', handler, excludeMiddleware: [guard] }] }
export const imperativeMany = defineRoutes([
  { path: '/tasks', method: 'GET', handler, middleware: [guard] },
  { path: '/admin', middleware: [guard], children: [{ path: '/users', method: 'GET', handler, excludeMiddleware: [guard] }] }
])
export const imperativeOne = defineRoute(handler, { path: '/tasks', method: 'GET', middleware: [guard] })
export const inAPair = defineRoutes([[handler, { path: '/tasks', method: 'GET', middleware: [guard] }]])
export const withARouteHandler = defineRoutes([
  { path: '/tasks', method: 'GET', middleware: [guard], handler: defineRouteHandler(handler) }
])

// The same guard on a decorator, which took it before.
export const onADecorator = Get('/tasks', { middleware: [guard] })

// What compiled before compiles still: a middleware written for the route's own event and for `unknown`.
const forTheRoute = async (event: IIncomingEvent, next: NextMiddleware<IIncomingEvent, unknown>): Promise<unknown> => await next(event)
class ForTheRoute { handle = forTheRoute }
export const routeTyped = defineRoutes([
  { path: '/a', handler, middleware: [forTheRoute, ForTheRoute, { module: forTheRoute }, 'alias'] },
  { path: '/b', handler, middleware: [{ module: ForTheRoute }], excludeMiddleware: [forTheRoute] }
])
export const withTypeArguments: RouteDefinition<IIncomingEvent> = { path: '/c', handler, middleware: [forTheRoute] }

// And a route that names its response may take the guard too.
export const namingItsResponse: RouteDefinition<IIncomingEvent, string> = { path: '/d', handler, middleware: [guard] }

// What is not a middleware is still refused.
// @ts-expect-error a number is not a middleware
export const aNumber: RouteDefinition = { path: '/tasks', handler, middleware: [42] }
// @ts-expect-error a middleware list is a list
export const notAList: RouteDefinition = { path: '/tasks', handler, middleware: guard }
// @ts-expect-error an object with no module is not a middleware
export const noModule: RouteDefinition = { path: '/tasks', handler, middleware: [{ priority: 1 }] }
// @ts-expect-error the same check in the imperative form
export const imperativeNumber = defineRoutes([{ path: '/tasks', handler, middleware: [42] }])
// @ts-expect-error and for the middleware a route drops
export const droppedNumber: RouteDefinition = { path: '/tasks', handler, excludeMiddleware: [42] }

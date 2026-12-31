import {
  Any, Controller, Delete, EventHandler, Fallback, Get, Match, Options, Patch, Post, Put, Routing,
  type DecoratorRouteDefinition, type FunctionalRouteDefinition, type IIncomingEvent, type RouteDefinition
} from '@stone-js/router'

/**
 * The options of a route decorator, as an application writes them.
 *
 * `RouteDefinition` ends in an index signature, on purpose: it is what lets a module declare a key on
 * a route without the router naming it. `Omit` over such a type drops every NAMED member and keeps
 * only the signature, so the options of every route decorator once accepted any value under any
 * name, `name: 42` as much as `rateLimit: 'a lot'`. The declarative form was therefore the one place
 * where a route was not checked, while the same route written as a definition was.
 *
 * Compiled under `strict` and `exactOptionalPropertyTypes`, against the built declarations.
 */

const handler = (): object => ({})
const aMiddleware = (event: IIncomingEvent, next: (event: IIncomingEvent) => unknown): unknown => next(event)

// A middleware written for the event its application receives (narrower than the router's own event
// interface) is a middleware for a decorator too: the decorator cannot know the event, so it must not
// refuse the one the middleware names.
interface NarrowEvent extends IIncomingEvent { readonly extra: string }
const narrowMiddleware = (event: NarrowEvent, next: (event: NarrowEvent) => Promise<string>): Promise<string> => next(event)
export const narrowEvent = Get('/users', { middleware: [narrowMiddleware] })
export const narrowGroup = Controller('/users', { middleware: [narrowMiddleware] })

// What the documentation shows compiles, on every decorator.
export const named = Get('/users', { name: 'users.index' })
export const everyKey = Match('/users', {
  name: 'users.index',
  strict: true,
  prefix: false,
  domain: ['api.example.com'],
  protocol: 'https',
  protocolPolicy: 'force-https',
  defaults: { page: 1 },
  rules: { id: /\d+/ },
  middleware: [aMiddleware],
  methods: ['GET', 'HEAD']
})
export const verbs = [
  Get('/a', { name: 'a' }), Post('/a', { name: 'a' }), Put('/a', { name: 'a' }), Patch('/a', { name: 'a' }),
  Delete('/a', { name: 'a' }), Options('/a', { name: 'a' }), Any('/a', { name: 'a' }), Fallback({ name: 'a' })
]
export const groups = [Controller('/users', { name: 'users', prefix: '/v2' }), EventHandler('/users', { strict: true })]

// A key the router does not know is still carried, as it always was: that is the module contract.
export const moduleKey = Get('/users', { someModule: { anything: true }, audit: 'on' })
export const groupModuleKey = Controller('/users', { someModule: 1 })

// What is not what a route says is refused, where it used to be accepted without a word.
// @ts-expect-error a name is a string
export const nameAsNumber = Get('/users', { name: 42 })
// @ts-expect-error a domain is a string or a list of strings
export const domainAsObject = Post('/users', { domain: { not: 'a string' } })
// @ts-expect-error middleware is a list
export const middlewareAsNumber = Put('/users', { middleware: 12 })
// @ts-expect-error `strict` is a boolean
export const strictAsText = Patch('/users', { strict: 'yes' })
// @ts-expect-error a prefix is a string, or `false` to escape the router's
export const prefixAsNumber = Delete('/users', { prefix: 3 })
// @ts-expect-error a protocol policy is one of three words
export const unknownPolicy = Options('/users', { protocolPolicy: 'sometimes' })
// @ts-expect-error the defaults are a record
export const defaultsAsText = Any('/users', { defaults: 'none' })
// @ts-expect-error the rules are patterns or strings
export const rulesAsNumbers = Fallback({ rules: { id: 7 } })
// @ts-expect-error and on `Match`, which every verb goes through
export const matchWithBadName = Match('/users', { name: 42 })
// @ts-expect-error and on the controller that groups the routes
export const controllerWithBadName = Controller('/users', { name: 42 })
// @ts-expect-error and on `@EventHandler`
export const eventHandlerWithBadMiddleware = EventHandler('/users', { middleware: 12 })

// The types the options are built from keep their named members too, for whoever derives from them.
export const decorated: DecoratorRouteDefinition = { name: 'users', strict: false }
export const functional: FunctionalRouteDefinition = { name: 'users', handler }
// @ts-expect-error a decorator route has a name that is a string
export const decoratedBad: DecoratorRouteDefinition = { name: 42 }
// @ts-expect-error a functional route has a name that is a string
export const functionalBad: FunctionalRouteDefinition = { name: 42, handler }

// And a route written as a definition is checked as before.
// @ts-expect-error a name is a string
export const definitionBad: RouteDefinition = { path: '/users', handler, name: 42 }
// @ts-expect-error the same check in a router's configuration, which is what `@Routing` takes
export const routingBad = Routing({ definitions: [{ path: '/users', handler, name: 42 }] })

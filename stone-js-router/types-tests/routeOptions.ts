import type { MiddlewareOptions } from '@stone-js/core'
import {
  Any, Controller, Delete, EventHandler, Fallback, Get, Match, Options, Patch, Post, Put,
  type AnyOptions, type ControllerOptions, type DeleteOptions, type EventHandlerOptions, type FallbackOptions,
  type GetOptions, type IIncomingEvent, type MatchOptions, type OptionsOptions, type PatchOptions, type PostOptions, type PutOptions
} from '@stone-js/router'

/**
 * The options of a route decorator, as an application writes them.
 *
 * A route definition names what the router reads (`name`, `middleware`, `domain`, `rules`...) and ends in
 * an index signature, so that a module can declare its own keys on a route without the router naming it.
 * The options of a decorator are the same keys, so a name the router reads is checked and a name only a
 * module reads is accepted. Compiled under `strict` and `exactOptionalPropertyTypes`, against the built
 * declarations: each `@ts-expect-error` below fails the compilation when the mistake stops being refused.
 */

const middleware = async (event: IIncomingEvent, next: (event: IIncomingEvent) => unknown): Promise<unknown> => await next(event)

// What the documentation shows compiles, on every decorator that takes options.
export const named = Get('/notes', { name: 'notes.index', strict: true, prefix: false })
export const guarded = Post('/notes', { middleware: [middleware], domain: ['api.example.com'], rules: { id: /\d+/ }, defaults: { page: 1 } })
export const everyVerb = [
  Put('/notes/:id', { name: 'notes.replace' }),
  Patch('/notes/:id', { name: 'notes.update' }),
  Delete('/notes/:id', { name: 'notes.delete' }),
  Options('/notes', { name: 'notes.options' }),
  Any('/notes', { name: 'notes.any' }),
  Fallback({ name: 'notes.fallback' }),
  Match('/notes', { name: 'notes.match', methods: ['GET', 'POST'] })
]
export const group = Controller('/notes', { name: 'notes', middleware: [middleware], children: undefined })
export const handlerGroup = EventHandler('/notes', { name: 'notes' })

// A key a module declares on a route is not the router's to name: it is still accepted.
export const moduleKeys = Get('/notes', { rateLimit: { max: 5, window: 60 }, validation: { body: {} }, anythingElse: 42 })

// A name the router reads is checked.
// @ts-expect-error `middleware` is a list of middleware, not a number
export const middlewareNotANumber = Get('/notes', { middleware: 12 })
// @ts-expect-error `name` is a string
export const nameNotANumber = Get('/notes', { name: 42 })
// @ts-expect-error `domain` is a string or a list of strings
export const domainNotAnObject = Get('/notes', { domain: { not: 'a string' } })
// @ts-expect-error `strict` is a boolean
export const strictNotAString = Post('/notes', { strict: 'yes' })
// @ts-expect-error `rules` maps a parameter to a pattern
export const rulesNotAList = Put('/notes/:id', { rules: ['\\d+'] })
// @ts-expect-error `prefix` is a string or `false`
export const prefixNotTrue = Patch('/notes', { prefix: true })
// @ts-expect-error `defaults` is a record
export const defaultsNotAString = Delete('/notes/:id', { defaults: 'none' })
// @ts-expect-error `protocol` is a string or a list of strings
export const protocolNotANumber = Options('/notes', { protocol: 443 })
// @ts-expect-error `isInternalHeader` is a boolean
export const internalNotAString = Any('/notes', { isInternalHeader: 'x-internal' })
// @ts-expect-error a group's `name` is a string too
export const groupNameNotANumber = Controller('/notes', { name: 42 })
// @ts-expect-error and so is the one of an event handler group
export const handlerGroupMiddlewareNotANumber = EventHandler('/notes', { middleware: 12 })

// The option types themselves carry the names: a mistake in a variable is refused as well.
export const getOptions: GetOptions = { name: 'notes.index' }
export const matchOptions: MatchOptions = { name: 'notes.match', methods: ['GET'] }
export const others: Array<AnyOptions | DeleteOptions | FallbackOptions | OptionsOptions | PatchOptions | PostOptions | PutOptions | ControllerOptions | EventHandlerOptions> = [{ name: 'x' }]
// @ts-expect-error `name` is a string in the type of the options as well
export const badGetOptions: GetOptions = { name: 42 }
// @ts-expect-error the keys of the options are the names of a route: only they and the index signature are known
export const keyofIsNotAnyString: keyof GetOptions extends string ? (string extends keyof GetOptions ? never : 'named') : never = 'never'

// The router declares its layer to the core: `@Middleware({ layer: 'router' })` compiles for whoever imports
// the router, and only for them.
export const routerLayer: MiddlewareOptions = { layer: 'router' }

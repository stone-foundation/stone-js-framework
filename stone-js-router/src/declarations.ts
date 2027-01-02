import { Route } from './Route'
import { MatcherOptions } from './matchers'
import { MixedPipe, PipeType } from '@stone-js/pipeline'
import { BindingKey, BindingValue, Event, FunctionalEventListener, IContainer, IncomingEvent, OutgoingResponse, Promiseable } from '@stone-js/core'

/**
 * The router has a pipeline of its own, `stone.router.middleware`, the one that runs with a route matched
 * and can read what the route declares. Declaring the layer is what lets `@Middleware({ layer: 'router' })`
 * compile for whoever uses the router: the core names no module, and a layer exists for the code that
 * imports the module that declares it.
 */
declare module '@stone-js/core' {
  interface MiddlewareLayers {
    router: 'stone.router.middleware'
  }
}

/**
 * Parameters passed in a route.
 */
export type RouteParams = Record<string, unknown>

/**
 * Supported HTTP methods.
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD'

/**
 * Represents a valid resolver for dependency binding.
 */
export type BindingResolver = (key: string, value: unknown, resolver?: DependencyResolver) => Promiseable<unknown>

/**
 * Represents a model bound to a route.
 */
export type IBoundModel = Function & { resolveRouteBinding: BindingResolver }

/**
 * Represents a bound instance.
 */
export type IBoundInstance = Record<string, (key: string, value: unknown) => Promiseable<unknown>>

/**
 * Represents an outgoing response.
 */
export type IOutgoingResponse = OutgoingResponse

/**
 * Represents an incoming event.
 * Generic interface for incoming events.
 * Standalone interface for incoming events.
 */
export interface IIncomingEvent extends IncomingEvent {
  url: URL
  host: string
  body?: unknown
  pathname: string
  method: HttpMethod
  query?: URLSearchParams
  decodedPathname?: string
  readonly isSecure?: boolean
  isMethod: (method: HttpMethod) => boolean
  getUri: (withDomain: boolean) => string | undefined
  setRouteResolver: <U extends IIncomingEvent, V = unknown>(resolver: () => Route<U, V>) => void
  /**
   * The resolved route, once routing has set one. Optional: before routing there is nothing to get,
   * and the router itself only reads it as a shortcut.
   */
  getRoute?: <U extends IIncomingEvent, V = unknown>() => Route<U, V> | undefined
}

/**
 * Represents a Stone incoming event.
 * Used only in StoneJS.
 */
export interface StoneIncomingEvent extends IncomingEvent {
  url: URL
  host: string
  body?: unknown
  pathname: string
  method: HttpMethod
  query?: URLSearchParams
  decodedPathname?: string
  readonly isSecure?: boolean
  is: (key: string, value: unknown) => boolean
  isMethod: (method: HttpMethod) => boolean
  getUri: (withDomain: boolean) => string | undefined
  acceptsTypes: (...types: string[]) => boolean | string
  preferredType: (types: string[], defaultType?: string) => string
  setRouteResolver: <U extends IIncomingEvent, V = unknown>(resolver: () => Route<U, V>) => void
  /**
   * The resolved route, once routing has set one. Optional: before routing there is nothing to get,
   * and the router itself only reads it as a shortcut.
   */
  getRoute?: <U extends IIncomingEvent, V = unknown>() => Route<U, V> | undefined
}

/**
 * Head meta descriptor.
*/
export interface HTMLMetaDescriptor {
  name?: string
  property?: string
  content: string
}

/**
 * Head link descriptor.
*/
export interface HTMLLinkDescriptor {
  rel: string
  href: string
  type?: string
  media?: string
  [attr: string]: any // optional: allow custom attributes
}

/**
 * Head script descriptor.
*/
export interface HTMLScriptDescriptor {
  src: string
  type?: string
  async?: boolean
  defer?: boolean
  [attr: string]: any
}

/**
 * Head style descriptor.
*/
export interface HTMLStyleDescriptor {
  content: string
  type?: string
  media?: string
}

/**
 * Head context.
*/
export interface HeadContext {
  title?: string
  description?: string
  metas?: HTMLMetaDescriptor[]
  links?: HTMLLinkDescriptor[]
  styles?: HTMLStyleDescriptor[]
  scripts?: HTMLScriptDescriptor[]
}

/**
 * Defines the structure for route matchers.
 */
export type IMatcher<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = (options: MatcherOptions<IncomingEventType, OutgoingResponseType>) => boolean

/**
 * Represents a dispatcher context.
 */
export interface DispatcherContext<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  event: IncomingEventType
  route: Route<IncomingEventType, OutgoingResponseType>
}

/**
 * Represents a class dispatcher.
 */
export type DispatchClass<
IncomingEventType extends IIncomingEvent,
OutgoingResponseType = unknown
> = new (...args: any[]) => IDispatcher<IncomingEventType, OutgoingResponseType>

/**
 * Defines the structure for route dispatchers.
 */
export interface IDispatcher<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  getName: (
    route: Route<IncomingEventType, OutgoingResponseType>
  ) => Promiseable<string>
  dispatch: (context: DispatcherContext<IncomingEventType, OutgoingResponseType>) => Promiseable<OutgoingResponseType>
}

/**
 * Collection of dispatchers for route handling.
 */
export type IDispatchers<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = Record<DispatcherType, DispatchClass<IncomingEventType, OutgoingResponseType>>

/**
 * Represents dispatcher types.
 */
export type DispatcherType = 'callable' | 'class' | 'component' | 'redirect'

/**
 * Represents an event handler class.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
*/
export type EventHandlerClass<
IncomingEventType extends IIncomingEvent,
OutgoingResponseType = unknown
> = new (...args: any[]) => IEventHandler<IncomingEventType, OutgoingResponseType> | unknown

/**
 * Represents an event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 * @param IncomingEventType - The type representing the incoming event.
 * @param OutgoingResponseType - The type representing the outgoing response.
 * @returns An event handler.
*/
export interface IEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  [k: string]: FunctionalEventHandler<IncomingEventType, OutgoingResponseType>
}

/**
 * Represents a factory event handler.
 *
 * The router calls the factory with its container, and a factory reads what it needs by name, most
 * often by destructuring: `({ tasks }) => (event) => tasks.list()`. The names are the aliases the
 * application registered, which no type of the router can list, so the parameter is `any`: any
 * function that takes the container, or one binding of it, is a factory. A parameter typed as the
 * container (`DependencyResolver | IContainer`) refused every factory that destructures, because the
 * container has no `tasks` member and the parameter was optional, so `undefined` had to fit too.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 * @param resolver - The route resolver.
 * @returns A functional event handler.
*/
export type FactoryEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = (resolver?: any) => FunctionalEventHandler<IncomingEventType, OutgoingResponseType>

/**
 * Represents a functional event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 * @param event - The incoming event.
 * @returns The outgoing response.
*/
export type FunctionalEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = (event: IncomingEventType) => Promiseable<OutgoingResponseType>

/**
 * Represents an event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type EventHandlerType<IncomingEventType extends IIncomingEvent, OutgoingResponseType = unknown> =
  | EventHandlerClass<IncomingEventType, OutgoingResponseType>
  | FactoryEventHandler<IncomingEventType, OutgoingResponseType>
  | FunctionalEventHandler<IncomingEventType, OutgoingResponseType>

/**
 * Represents a meta event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export interface MetaEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  action?: string
  isClass?: boolean
  isFactory?: boolean
  module: EventHandlerType<IncomingEventType, OutgoingResponseType>
}

/**
 * Represents a mixed event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type MixedEventHandler<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> = MetaEventHandler<IncomingEventType, OutgoingResponseType>
| FunctionalEventHandler<IncomingEventType, OutgoingResponseType>
| MetaComponentEventHandler<IncomingEventType, OutgoingResponseType>
| { action: string }

/**
 * Represents a component event handler class.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
*/
export type ComponentEventHandlerClass<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = new (...args: any[]) => IComponentEventHandler<IncomingEventType, OutgoingResponseType>

/**
 * Represents a component event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
*/
export interface IComponentEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  render: (options: any) => Promiseable<unknown>
  head?: (options: any) => Promiseable<HeadContext>
  handle?: FunctionalEventHandler<IncomingEventType, OutgoingResponseType>
}

/**
 * Represents a factory component event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
*/
export type FactoryComponentEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = (resolver?: DependencyResolver | IContainer) => IComponentEventHandler<IncomingEventType, OutgoingResponseType>

/**
 * Represents a component event handler type.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type ComponentEventHandlerType<IncomingEventType extends IIncomingEvent, OutgoingResponseType = unknown> =
  | ComponentEventHandlerClass<IncomingEventType, OutgoingResponseType>
  | FactoryComponentEventHandler<IncomingEventType, OutgoingResponseType>

/**
 * Represents a meta component event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export interface MetaComponentEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> {
  lazy?: boolean
  layout?: unknown
  isClass?: boolean
  isFactory?: boolean
  isComponent?: boolean
  module: ComponentEventHandlerType<IncomingEventType, OutgoingResponseType> | LazyComponentEventHandler<IncomingEventType, OutgoingResponseType>
}

/**
 * Represents a lazy component event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type LazyComponentEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = () => Promise<ComponentEventHandlerType<IncomingEventType, OutgoingResponseType>>

/**
 * Represents a lazy factory component event handler.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type LazyFactoryComponentEventHandler<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = () => Promise<FactoryComponentEventHandler<IncomingEventType, OutgoingResponseType>>

/**
 * Represents a lazy component event handler class.
 *
 * @template IncomingEventType - The type representing the incoming event.
 * @template OutgoingResponseType - The type representing the outgoing response.
 */
export type LazyComponentEventHandlerClass<
  IncomingEventType extends IIncomingEvent,
  OutgoingResponseType = unknown
> = () => Promise<ComponentEventHandlerClass<IncomingEventType, OutgoingResponseType>>

/**
 * Dependency resolver.
 * Used to resolve dependencies for a given module.
 *
 * @param module - The module to resolve.
 * @returns The resolved module.
 */
export interface DependencyResolver {
  has: (key: BindingKey) => boolean
  resolve: <V extends BindingValue>(key: BindingKey, singleton?: boolean) => V
}

/**
 * `Omit` that keeps the named members of a type that also has an index signature.
 *
 * `Omit<T, K>` is `Pick<T, Exclude<keyof T, K>>`, and `keyof` a type with an index signature is
 * `string | number`: nothing is excluded, and `Pick` over that keeps only the signature. Every named
 * member is lost and the result accepts any value under any name. A route definition ends in such a
 * signature (it is what lets a module declare a key on a route without the router naming it), so the
 * route types derived from it with `Omit` checked nothing. This removes the members named by `K`,
 * keeps every other named member with its type and its optionality, and keeps the signature.
 *
 * @typeParam T - The type to take members from.
 * @typeParam K - The names of the members to leave out.
 */
export type OmitKnown<T, K extends PropertyKey> = { [P in keyof T as P extends K ? never : P]: T[P] }

/**
 * Defines a route using a decorator.
 *
 * A decorator is written on a class or a method that does not say which event it will be given or
 * what it will answer, so both types default to `any` here, unlike the other route types: a middleware
 * written for `IncomingHttpEvent` and `OutgoingHttpResponse` is a middleware for the routes of a
 * decorator, and a default that is narrower than what the middleware names would refuse it (a function
 * is contravariant in its parameters, `next` included). Everything that does not depend on the event
 * or on the response keeps its own type.
 */
export type DecoratorRouteDefinition<
  IncomingEventType extends IIncomingEvent = any,
  OutgoingResponseType = any
> = OmitKnown<RouteDefinition<IncomingEventType, OutgoingResponseType>, 'path' | 'handler' | 'method' | 'children'>

/**
 * Defines a page route using a decorator.
 */
export type DecoratorPageRouteDefinition<
  IncomingEventType extends IIncomingEvent = any,
  OutgoingResponseType = any
> = OmitKnown<PageRouteDefinition<IncomingEventType, OutgoingResponseType>, 'path' | 'handler' | 'method' | 'children'>

/**
 * Defines a functional route without path, methods, or children.
 */
export type FunctionalRouteDefinition<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> = OmitKnown<RouteDefinition<IncomingEventType, OutgoingResponseType>, 'path' | 'methods' | 'method' | 'children'>

/**
 * Defines a functional page route without path, methods, or children.
 */
export type FunctionalPageRouteDefinition<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> = OmitKnown<PageRouteDefinition<IncomingEventType, OutgoingResponseType>, 'path' | 'methods' | 'method' | 'children'>

/**
 * Defines a decorator route group without fallback, alias, or methods.
 */
export type DecoratorGroupRouteDefinition<
  IncomingEventType extends IIncomingEvent = any,
  OutgoingResponseType = any
> = OmitKnown<DecoratorRouteDefinition<IncomingEventType, OutgoingResponseType>, 'fallback' | 'alias' | 'methods'>

/**
 * Defines a functional route group with a required path.
 */
export type FunctionalRouteGroupDefinition<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> = OmitKnown<FunctionalRouteDefinition<IncomingEventType, OutgoingResponseType>, 'handler' | 'fallback' | 'alias'> & { path: string }

/**
 * Represents a page route definition.
 */
export interface PageRouteDefinition<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> extends RouteDefinition<IncomingEventType, OutgoingResponseType> {
  methods?: never
}

/**
 * Represents the route protocol Policy
 */
export type ProtocolPolicy = 'inherit' | 'force-http' | 'force-https'

/**
 * Represents the structure of a route definition.
 */
export interface RouteDefinition<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> {
  name?: string
  strict?: boolean
  /**
   * This route's relation to the router's global `prefix`.
   *
   * Unset, the global prefix applies, which is what an API route wants: `/tasks` under a `/v1`
   * router is `/v1/tasks`. `false` escapes it, for the routes that must not move when the API
   * version does: a health probe is asked by a load balancer that knows no version, and a probe
   * that changes address on a `/v2` migration is a probe that goes dark. A string replaces the
   * global prefix for this route alone, the same per-route-wins rule as `strict` and
   * `protocolPolicy`.
   */
  prefix?: string | false
  fallback?: boolean
  method?: HttpMethod
  methods?: HttpMethod[]
  path: string | string[]
  domain?: string | string[]
  isInternalHeader?: boolean
  protocol?: string | string[]
  protocolPolicy?: ProtocolPolicy
  defaults?: Record<string, unknown>
  rules?: Record<string, RegExp | string>
  bindings?: Record<string, IBoundModel | BindingResolver | string>
  handler?: MixedEventHandler<IncomingEventType, OutgoingResponseType>
  /**
   * The middleware of this route, and of its children.
   *
   * Typed for any event and any response, as a decorator's options are (`DecoratorRouteDefinition`):
   * a middleware names the event and the response it was written for (`IncomingEvent` and
   * `OutgoingResponse` for the guards of `@stone-js/auth` and `@stone-js/authz`, an HTTP event for one
   * of your own), and a route that says which event it takes would refuse it, since a function is
   * contravariant in its parameters, `next` included.
   */
  middleware?: Array<MixedPipe<any, any>>
  children?: Array<RouteDefinition<IncomingEventType, OutgoingResponseType>>
  /** The middleware this route drops, by reference, from those it inherits. Typed like `middleware`. */
  excludeMiddleware?: Array<PipeType<any, any>>
  redirect?: string | Record<string, unknown> | RouteDefinitionRedirect<IncomingEventType>

  /**
   * Anything a module declares on a route.
   *
   * This is deliberate, and it is what keeps the router agnostic. A route definition is the one place
   * that describes a route, so modules declare what they need on it, `validation`, `resource`,
   * `auth`, `authz`, and each reads back the part it owns through `route.getOption(name)`. The router
   * carries them and never interprets them, exactly as the kernel carries an event it knows nothing
   * about. Naming those keys here would tie this package's public type to modules it does not depend
   * on, and would buy nothing: an index signature already accepts every one of them.
   */
  [k: string]: unknown
}

/**
 * Represents a route definition redirect function.
 */
export type RouteDefinitionRedirect<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> = (route: Route<IncomingEventType, OutgoingResponseType>, event: IncomingEventType) => Promiseable<string | Record<string, unknown>>

/**
 * A route option that a module reads, and where to find that module.
 *
 * The router never reads these options: a module's route middleware does, and only once the module
 * is enabled. What the router knows is that the option exists, so an application that declares it
 * without enabling the module can be refused at start instead of served without it.
 */
export interface GuardedRouteOption {
  /** The package whose module reads the option. */
  package: string
  /** How to enable it, in the words an application writes: its decorator, or its blueprint. */
  activate: string
  /** The handler decorator that says the same thing as the option, if the module has one. */
  decorator?: string
  /**
   * The metadata key that decorator records on the handler.
   *
   * A string, so the router can look for the declaration by key without importing the module.
   */
  metadataKey?: string
}

/**
 * Options for configuring the router.
 */
export interface RouterOptions<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> {
  /** Base path prefix applied to all routes. */
  prefix?: string

  /**
   * Module props that compose down a group instead of being replaced by the child's value.
   *
   * Contributed by modules through their blueprints (`stone.router.composableProps`), never named by
   * the router itself: `@stone-js/authz` declares `authz` composable so a group policy holds for
   * every child on top of the child's own.
   */
  composableProps?: string[]

  /**
   * The route options a module reads, by name: what a route may declare that only an enabled module
   * enforces (`auth`, `authz`, `validation`, `rateLimit`, `resource`).
   *
   * A route that declares one of these, or whose handler carries the decorator that says the same,
   * while no enabled module enforces it (see `enforcedOptions`), stops the application at start:
   * left alone, the declaration would be ignored without a word and the route would run without it.
   * A third-party module adds its own entry here, and an option that is not listed is the
   * application's own and is never checked.
   */
  guardedOptions?: Record<string, GuardedRouteOption>

  /**
   * The route options an enabled module (or the application) enforces.
   *
   * Contributed by modules through their blueprints (`stone.router.enforcedOptions`), never by the
   * router: enabling `@stone-js/auth`, by its decorator or its blueprint, is what adds `auth` here.
   * An application that reads an option with a middleware of its own adds the name itself.
   */
  enforcedOptions?: string[]

  /** Enables strict path matching. */
  strict?: boolean

  /** Protocol Policy for all routes. */
  protocolPolicy?: ProtocolPolicy

  /** Maximum depth allowed in route definitions. */
  maxDepth: number

  /** Maximum request URI length (characters) accepted before matching. Defaults to 2048. */
  maxUriLength?: number

  /** Skips middleware execution for specific routes. */
  skipMiddleware?: boolean

  /** Custom event emitter for handling application events. */
  eventEmitter?: IEventEmitter

  /** Custom rules for route matching, defined as regular expressions. */
  rules?: Record<string, RegExp>

  /** Default parameter values for routes. */
  defaults?: Record<string, unknown>

  /** Resolver used to resolve dependencies. */
  dependencyResolver?: DependencyResolver

  /** Custom function bindings for specific route behaviors. */
  bindings?: Record<string, IBoundModel | BindingResolver>

  /** List of matchers used to validate and match routes. */
  matchers: Array<IMatcher<IncomingEventType, OutgoingResponseType>>

  /** Dispatchers used for handling callable and controller-based routes. */
  dispatchers: IDispatchers<IncomingEventType, OutgoingResponseType>

  /** Array of route definitions to be included in the router. */
  definitions: Array<RouteDefinition<IncomingEventType, OutgoingResponseType>>

  /** List of middleware applied during route resolution. */
  middleware?: Array<MixedPipe<IncomingEventType, OutgoingResponseType>>

  /**
   * Performs the platform's navigation effect. Defaults to the browser navigator
   * (History API plus a navigation event); a native application supplies its own.
   */
  navigator?: RouterNavigator
}

/**
 * Options for navigation.
 */
export interface NavigateOptions {
  name: string
  hash?: string
  query?: Record<string, string | number | boolean>
  params?: Record<string, string | number | boolean>
}

/**
 * The resolved navigation intent handed to a {@link RouterNavigator}.
 *
 * The router has already done the platform-independent work: a named route has been
 * generated into a path, so the navigator only performs the platform's effect.
 */
export interface NavigationContext {
  /** The resolved path to navigate to. */
  path: string

  /** Whether to replace the current entry instead of pushing a new one. */
  replace: boolean

  /** The original navigation options (route name, params, query, hash). */
  options: Partial<NavigateOptions>
}

/**
 * Performs the navigation effect for one platform.
 *
 * Navigation is the one router operation that is not platform-independent: the browser
 * pushes onto the History API and dispatches an event, while a native application drives
 * a navigation stack instead. Everything before the effect (matching, generating a path
 * from a route name) is shared, so only this last step is delegated.
 *
 * @param context - The resolved navigation intent.
 */
export type RouterNavigator = (context: NavigationContext) => void

/**
 * Options for generating routes.
 */
export interface GenerateOptions extends NavigateOptions {
  protocol?: string
  withDomain?: boolean
}

/**
 * Event emitter for handling application events.
 */
export interface IEventEmitter {
  emit: ((event: Event) => Promiseable<void>) &
  ((event: CustomEvent) => Promiseable<void>) &
  ((event: string, ...args: unknown[]) => Promiseable<void>)
  on: ((event: Event, listener: FunctionalEventListener) => void) &
  ((event: string, listener: FunctionalEventListener) => void) &
  ((event: CustomEvent, listener: FunctionalEventListener) => void)
  off: ((event: Event, listener: FunctionalEventListener) => void) &
  ((event: string, listener: FunctionalEventListener) => void) &
  ((event: CustomEvent, listener: FunctionalEventListener) => void)
}

/**
 * Options for configuring a regular expression pattern.
 */
export interface RegexPatternOptions {
  path: string
  domain?: string
  strict?: boolean
  defaults?: Record<string, unknown>
  rules?: Record<string, RegExp | string>
}

/**
 * Defines route segment constraints.
 */
export interface RouteSegmentConstraint {
  param: string
  match: string
  alias: string
  prefix: string
  suffix: string
  default: unknown
  optional: boolean
  quantifier: string
  rule: RegExp | string
}

/**
 * Represents the yargs argument vector.
 */
export interface IArgv {
  positional: (name: string, options: { type: string, choices: string[], desc: string }) => IArgv
}

/**
 * Command options.
 *
 * Represents the configuration options for a CLI command.
 */
export interface RouterCommandOptions {
  name: string
  desc?: string
  args?: string | string[]
  alias?: string | string[]
  options?: (yargs: IArgv) => IArgv
}

/**
 * Represents CommandHandlerClass.
 */
export type CommandHandlerClass<
  W extends IIncomingEvent = IIncomingEvent,
  X = unknown
> = new (...args: any[]) => ICommandHandler<W, X>

/**
 * Represents the CommandHandler function for the Node Console Adapter.
 */
export interface ICommandHandler<
  W extends IIncomingEvent = IIncomingEvent,
  X = unknown
> {
  handle: FunctionalEventHandler<W, X>
  match?: (event: W) => boolean
}

/**
 * Represents MetaCommandHandler.
 */
export interface MetaCommandHandler<
  W extends IIncomingEvent = IIncomingEvent,
  X = unknown
> {
  isClass?: boolean
  isFactory?: boolean
  options: RouterCommandOptions
  module: CommandHandlerClass<W, X>
}

import { Route } from './Route'
import { HTTP_METHODS } from './constants'
import { IIncomingEvent } from './declarations'
import { RouterError } from './errors/RouterError'
import { RouteNotFoundError } from './errors/RouteNotFoundError'
import { MethodNotAllowedError } from './errors/MethodNotAllowedError'

/**
 * What the collection reads of a route to tell it from another: any route's options fit.
 */
interface DeclaredRoute {
  path?: unknown
  name?: unknown
  method?: unknown
  domain?: unknown
  handler?: unknown
  redirect?: unknown
  isInternalHeader?: unknown
}

/**
 * Manages a collection of `Route` instances.
 *
 * @template IncomingEventType - The type of incoming HTTP events.
 * @template OutgoingResponseType - The type of outgoing HTTP responses.
 */
export class RouteCollection<
  IncomingEventType extends IIncomingEvent = IIncomingEvent,
  OutgoingResponseType = unknown
> {
  /**
   * A map of all routes using a unique key combining method and path.
   */
  private readonly routes: Map<string, Route<IncomingEventType, OutgoingResponseType>> = new Map()

  /**
   * A map of named routes for quick lookup by name.
   */
  private readonly nameList: Map<string, Route<IncomingEventType, OutgoingResponseType>> = new Map()

  /**
   * A map of routes grouped by HTTP methods.
   */
  private readonly methodList: Map<string, Map<string, Route<IncomingEventType, OutgoingResponseType>>> = new Map()

  /**
   * Factory method to create a `RouteCollection` instance.
   *
   * @param routes - Optional array of `Route` instances to initialize the collection.
   * @returns A new `RouteCollection` instance.
   */
  static create<
    IncomingEventType extends IIncomingEvent = IIncomingEvent,
    OutgoingResponseType = unknown
  >(routes?: Array<Route<IncomingEventType, OutgoingResponseType>>): RouteCollection<IncomingEventType, OutgoingResponseType> {
    return new this(routes)
  }

  /**
   * Constructs a `RouteCollection` instance.
   *
   * @param routes - Optional array of `Route` instances to initialize the collection.
   */
  constructor (routes?: Array<Route<IncomingEventType, OutgoingResponseType>>) {
    if (Array.isArray(routes)) {
      routes.forEach((route) => this.add(route))
    }
  }

  /**
   * Retrieves the total number of routes in the collection.
   */
  public get size (): number {
    return this.getRoutes().length
  }

  /**
   * Adds a `Route` to the collection.
   *
   * @param route - The `Route` to add.
   * @returns The updated `RouteCollection` instance.
   */
  public add (route: Route<IncomingEventType, OutgoingResponseType>): this {
    this.addToCollections(route)
    this.addToMethodList(route)
    this.addToNameList(route)
    return this
  }

  /**
   * Matches a `Route` based on an incoming event.
   *
   * @param event - The incoming HTTP event.
   * @param includingMethod - Whether to consider the HTTP method during matching. Defaults to `true`.
   * @returns The matched `Route`.
   * @throws {RouteNotFoundError} If no route matches the event.
   */
  public match (event: IncomingEventType, includingMethod: boolean = true): Route<IncomingEventType, OutgoingResponseType> {
    const routes = this.getRoutesByMethod(event.method)
    const route = this.matchAgainstRoutes(routes, event, includingMethod)
    return this.handleMatchedRoute(event, route)
  }

  /**
   * Checks if a named route exists.
   *
   * @param name - The name of the route.
   * @returns `true` if the named route exists, `false` otherwise.
   */
  public hasNamedRoute (name: string): boolean {
    return this.nameList.has(name)
  }

  /**
   * Retrieves a route by name.
   *
   * @param name - The name of the route.
   * @returns The corresponding `Route`, or `undefined` if not found.
   */
  public getByName (name: string): Route<IncomingEventType, OutgoingResponseType> | undefined {
    return this.nameList.get(name)
  }

  /**
   * Retrieves all routes for a given HTTP method.
   *
   * @param method - The HTTP method.
   * @returns An array of matching routes.
   */
  public getRoutesByMethod (method: string): Array<Route<IncomingEventType, OutgoingResponseType>> {
    return Array.from(this.methodList.get(method.toUpperCase())?.values() ?? [])
  }

  /**
   * Retrieves all registered routes as an array.
   *
   * @returns An array of all routes.
   */
  public getRoutes (): Array<Route<IncomingEventType, OutgoingResponseType>> {
    return Array.from(this.routes.values())
  }

  /**
   * Dumps all routes as an array of JSON objects.
   *
   * @returns An array of route definitions.
   */
  public async dump (): Promise<Array<Record<string, unknown>>> {
    const result: Array<Record<string, string>> = []

    for (const [method, routeMap] of this.methodList.entries()) {
      const routes = this.removeInternalHeaders(Array.from(routeMap.values()))
      for (const route of routes) {
        const routeJson = await route.toJSON()
        result.push({ ...routeJson, method })
      }
    }

    return result.sort((a, b) => a.path?.localeCompare(b.path))
  }

  /**
   * Converts all routes to a JSON string.
   *
   * @returns A JSON string representing all routes.
   */
  public async toString (): Promise<string> {
    return JSON.stringify(await this.dump())
  }

  /**
   * Implements the iterable protocol for iterating over routes.
   *
   * @returns An iterator for the routes.
   */
  public [Symbol.iterator] (): Iterator<Route<IncomingEventType, OutgoingResponseType>> {
    let index = -1
    const routes = this.getRoutes()

    return {
      next: (): IteratorResult<Route<IncomingEventType, OutgoingResponseType>> => ({
        value: routes[++index],
        done: !(index in routes)
      })
    }
  }

  /**
   * What makes two routes the same route: their method and their path, whatever else they say.
   *
   * It is the key of the collection, and what the startup check compares, so the two cannot disagree.
   *
   * @param options - The route, or the options it is built with.
   * @returns The key, for example `GET./tasks`.
   */
  static keyOf (options: { method?: unknown, path?: unknown }): string {
    return `${String(options.method)}.${String(options.path)}`
  }

  /**
   * Whether a route that comes after another one under the same key is a mistake.
   *
   * It is, unless one of the two is the `HEAD` route derived from a `GET`, which an explicit route
   * may always supersede.
   *
   * @param existing - The route already held under the key, if any.
   * @param route - The route that comes after it.
   * @returns `true` when the two cannot both be held.
   */
  static isDuplicate (existing: DeclaredRoute | undefined, route: DeclaredRoute): boolean {
    return existing !== undefined && existing.isInternalHeader !== true && route.isInternalHeader !== true
  }

  /**
   * Says which two routes collide, so a duplicate is found by reading the message.
   *
   * @param key - The key both routes share.
   * @param existing - The route that was there first.
   * @param route - The route that came second.
   * @returns The message, in one line.
   */
  static duplicateMessage (key: string, existing: DeclaredRoute, route: DeclaredRoute): string {
    return `Duplicate route detected for "${key}". Two routes cannot share the same method and path: ` +
      `${describeRoute(existing)} and ${describeRoute(route)} both answer ${String(route.method)} ${String(route.path)}. ` +
      'Declare it once, or give one of them another method or path.'
  }

  private addToCollections (route: Route<IncomingEventType, OutgoingResponseType>): void {
    const key = RouteCollection.keyOf({ method: route.getOption('method'), path: route.getOption('path') })
    const existing = this.routes.get(key)

    // Fail fast on a genuine duplicate (same method + path) instead of silently
    // overwriting it, which was near-impossible to debug. The auto-derived HEAD
    // route (`isInternalHeader`) may always be superseded by an explicit one.
    if (existing !== undefined && RouteCollection.isDuplicate(declaredBy(existing), declaredBy(route))) {
      throw new RouterError(RouteCollection.duplicateMessage(key, declaredBy(existing), declaredBy(route)))
    }

    this.routes.set(key, route)
  }

  private addToMethodList (route: Route<IncomingEventType, OutgoingResponseType>): void {
    const path = route.getOption<string>('path')
    const method = route.getOption<string>('method')

    if (method !== undefined && path !== undefined) {
      !this.methodList.has(method) && this.methodList.set(method, new Map())
      this.methodList.get(method)?.set(path, route)
    }
  }

  private addToNameList (route: Route<IncomingEventType, OutgoingResponseType>): void {
    const name = route.getOption<string>('name')
    name !== undefined && this.nameList.set(name, route)
  }

  private matchAgainstRoutes (
    routes: Array<Route<IncomingEventType, OutgoingResponseType>>,
    event: IncomingEventType,
    includingMethod: boolean
  ): Route<IncomingEventType, OutgoingResponseType> | undefined {
    return routes
      .slice()
      .sort((a, b) => {
        // Fallback routes are always evaluated last.
        const fallbackDelta = (a.isFallback() ? 1 : 0) - (b.isFallback() ? 1 : 0)
        if (fallbackDelta !== 0) { return fallbackDelta }
        // Otherwise the most specific route wins (static > required > optional > catch-all),
        // deterministically and independently of declaration order.
        return b.getScore() - a.getScore()
      })
      .find(route => route.matches(event, includingMethod))
  }

  private handleMatchedRoute (event: IncomingEventType, route?: Route<IncomingEventType, OutgoingResponseType>): Route<IncomingEventType, OutgoingResponseType> {
    if (route !== undefined) return route

    const others = this.checkForAlternateVerbs(event)

    if (others.length > 0) return this.getRouteForMethods(event, others)

    throw new RouteNotFoundError(`Route ${String(event.decodedPathname)} could not be found.`)
  }

  private checkForAlternateVerbs (event: IncomingEventType): string[] {
    return HTTP_METHODS.filter(
      method =>
        method.toUpperCase() !== event.method?.toUpperCase() &&
        this.matchAgainstRoutes(
          this.removeInternalHeaders(this.getRoutesByMethod(method)),
          event,
          false
        ) !== undefined
    )
  }

  private removeInternalHeaders (routes: Array<Route<IncomingEventType, OutgoingResponseType>>): Array<Route<IncomingEventType, OutgoingResponseType>> {
    return routes.filter(route => !route.getOption<boolean>('isInternalHeader', false))
  }

  private getRouteForMethods (event: IncomingEventType, methods: string[]): Route<IncomingEventType, OutgoingResponseType> {
    const allow = methods.join(', ')

    if (event.isMethod?.('OPTIONS')) {
      return Route.create<IncomingEventType, OutgoingResponseType>({
        method: 'OPTIONS',
        path: event.decodedPathname ?? event.pathname,
        handler: (_event: IncomingEventType) => ({
          statusText: '',
          statusCode: 200,
          headers: { Allow: allow },
          content: ''
        } as unknown as OutgoingResponseType)
      })
    }

    // Carry the allowed methods on the error so the error handler can emit the
    // mandatory `Allow` header (RFC 7231 §6.5.5), not only a text message.
    throw new MethodNotAllowedError(
      `Method ${String(event.method)} is not supported for ${String(event.decodedPathname)}. Supported methods: ${allow}.`,
      { metadata: { allowedMethods: methods } }
    )
  }
}

/**
 * A route as the person who declared it would point at it: its name and what handles it.
 *
 * @param options - The options the route is built with.
 * @returns For example `route "tasks.list" (TasksController@list)`.
 */
function describeRoute (options: DeclaredRoute): string {
  const name = typeof options.name === 'string' && options.name !== '' ? `route "${options.name}"` : 'an unnamed route'
  const domain = typeof options.domain === 'string' && options.domain !== '' ? ` on ${options.domain}` : ''

  return `${name}${domain} (${describeHandler(options)})`
}

/**
 * What handles a route: a class and its action, a function, or a redirect.
 *
 * @param options - The options the route is built with.
 * @returns A short description, never empty.
 */
function describeHandler (options: DeclaredRoute): string {
  if (options.redirect !== undefined) { return 'a redirect' }

  // A handler is a function, or the object that carries one (`module`) and the action to call on it.
  const handler = options.handler as { module?: unknown, action?: unknown } | Function | undefined
  const module = typeof handler === 'function' ? handler : handler?.module
  const action = typeof handler === 'function' ? undefined : handler?.action

  if (typeof module !== 'function') { return 'a handler' }
  if (module.name === '') { return 'an anonymous function' }

  return action === undefined ? module.name : `${module.name}@${String(action)}`
}

/**
 * What a route declares, read the way the collection reads every option.
 *
 * @param route - The route.
 * @returns Its method, path, name, domain, handler and redirect, and whether it is a derived `HEAD`.
 */
function declaredBy (route: Route<any, any>): DeclaredRoute {
  return {
    path: route.getOption('path'),
    name: route.getOption('name'),
    method: route.getOption('method'),
    domain: route.getOption('domain'),
    handler: route.getOption('handler'),
    redirect: route.getOption('redirect'),
    isInternalHeader: route.getOption('isInternalHeader')
  }
}

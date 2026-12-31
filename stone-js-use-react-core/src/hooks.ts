import { RouteEvent } from '@stone-js/router'
import { Config } from '@stone-js/config'
import { useContext, useEffect, useState } from 'react'
import { EventEmitter, IBlueprint, IContainer } from '@stone-js/core'
import { StoneContext } from './StoneContext'
import { IRoute, IRouter, ReactIncomingEvent, StoneContextType } from './declarations'
/**
 * React hooks for Stone.js.
 *
 * Every page/component rendered by `@stone-js/use-react` is wrapped in `<StonePage>`, which
 * publishes the request-scoped {@link StoneContextType} (container, event, data) on React's
 * context. These hooks read that context and resolve framework services from the DI container,
 * so components reach the router, runtime, config, events, etc. without prop-drilling or
 * touching the container directly. They work identically on the server (SSR/SSG) and the
 * client (CSR/hydration).
 */

/**
 * Access the full Stone context (container, current event, page data) for the current render.
 *
 * @returns The Stone context.
 * @throws {Error} When called outside a Stone-rendered tree (no provider in scope).
 */
export function useStone (): StoneContextType {
  const context = useContext(StoneContext)
  if (context?.container === undefined) {
    throw new Error('useStone(): no Stone context found. Stone hooks can only be used inside a page/component rendered by @stone-js/use-react.')
  }
  return context
}

/**
 * Access the request-scoped service container.
 *
 * @returns The service container.
 */
export function useContainer (): IContainer {
  return useStone().container
}

/**
 * Access the current incoming event.
 *
 * @returns The incoming event for this render.
 */
export function useEvent (): ReactIncomingEvent {
  return useStone().event
}

/**
 * Access the raw, platform-specific event that produced this render.
 *
 * This is the untouched native event captured by the adapter (e.g. Node's
 * `IncomingMessage`, the AWS Lambda event, or the browser event). Returns `undefined`
 * when the adapter did not attach one. Prefer {@link useEvent} for normalised access;
 * reach for the raw event only for platform-specific needs.
 *
 * @template TRawEvent - The expected raw event type.
 * @returns The raw event, or `undefined`.
 */
export function useRawEvent<TRawEvent = unknown> (): TRawEvent | undefined {
  return useEvent().source?.rawEvent as TRawEvent | undefined
}

/**
 * Where the application is: the route it matched and the address it matched it for.
 */
export interface CurrentLocation {
  /** The matched route, or `undefined` before any. */
  route: IRoute | undefined
  /** The path the route was matched for, which is not the route's own pattern. */
  pathname: string | undefined
}

/**
 * Follow the application as it navigates.
 *
 * **A component cannot read this from the context.** The context a page is rendered with holds the
 * event that produced the page, and a layout is mounted once, with the first one. When the router then
 * navigates, it renders the new page into the layout's outlet and leaves the layout, and the context it
 * holds, as they were. What does change is what the router announces, so this listens to that.
 *
 * It reads what the announcement carries and nothing else. The route's parameters are bound after the
 * announcement leaves, and a route is one object for every navigation that lands on it, so they could be
 * the previous navigation's, or missing: the address the event carries is what belongs to this one.
 * A navigation that changes only the address (the same route, another note) is a new state, where
 * comparing routes alone would have found nothing to update.
 *
 * Read both together when both are needed: each call is one subscription to the router.
 *
 * @returns The current route and path, kept up to date.
 */
export function useLocation (): CurrentLocation {
  const router = useRouter()
  const event = useEvent()
  const [location, setLocation] = useState<CurrentLocation>(() => ({ route: router.getCurrentRoute(), pathname: event?.pathname }))

  useEffect(() => {
    const onRouted = (routed: RouteEvent): void => {
      const route = routed.get<IRoute>('route')
      const pathname = routed.get<{ pathname?: string }>('event')?.pathname

      setLocation((previous) => previous.route === route && previous.pathname === pathname ? previous : { route, pathname })
    }

    router.on(RouteEvent.ROUTED, onRouted)

    return () => { router.off(RouteEvent.ROUTED, onRouted) }
  }, [router])

  return location
}

/**
 * Access the currently matched route, or `undefined` when none is active.
 *
 * Reactive on the client: it updates on every SPA navigation (the router's `ROUTED`
 * event), including one that lands on the same route with other parameters. On the server it
 * reflects the route matched for the current request.
 *
 * @returns The current route, or `undefined`.
 */
export function useRoute (): IRoute | undefined {
  return useLocation().route
}

/**
 * Access the path the application is on.
 *
 * The same live answer as {@link useRoute}, as the address rather than the route: `/notes/2`, where
 * the route says `/notes/:id`. Unlike `useEvent().pathname`, which is the event the page was first
 * rendered for and stays so inside a layout, it follows every SPA navigation. On the server it is the
 * path of the current request.
 *
 * @returns The current path, or `undefined` when the event carries none.
 */
export function usePathname (): string | undefined {
  return useLocation().pathname
}

/**
 * Access the data produced by the page's `handle()` (its loader).
 *
 * @template TData - The shape returned by the page loader.
 * @returns The page data, or `undefined` when the page has no loader.
 */
export function useData<TData = unknown> (): TData | undefined {
  return useStone().data as TData | undefined
}

/**
 * Resolve any service from the container by its binding key (alias or class).
 *
 * @template TService - The resolved service type.
 * @param key - The binding key (e.g. `'router'`) or class constructor.
 * @returns The resolved service.
 */
export function useService<TService = unknown> (key: any): TService {
  return useContainer().make(key) as TService
}

/**
 * Access the application blueprint (merged, read-only configuration tree).
 *
 * @returns The blueprint.
 */
export function useBlueprint (): IBlueprint {
  return useContainer().make<IBlueprint>('blueprint')
}

/**
 * Access the application configuration.
 *
 * @returns The config instance.
 */
export function useConfig (): Config {
  return useContainer().make<Config>('config')
}

/**
 * Access the router (navigate, generate URLs, inspect the current route).
 *
 * @returns The router.
 */
export function useRouter (): IRouter {
  return useContainer().make<IRouter>('router')
}

/**
 * Access the application event emitter (subscribe to / emit domain events).
 *
 * @returns The event emitter.
 */
export function useEventEmitter (): EventEmitter {
  return useContainer().make<EventEmitter>('eventEmitter')
}

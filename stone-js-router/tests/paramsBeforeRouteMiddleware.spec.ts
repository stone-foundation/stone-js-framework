import { Router } from '../src/Router'
import { RouteEvent } from '../src/events/RouteEvent'
import { RouterError } from '../src/errors/RouterError'
import { routerBlueprint } from '../src/options/RouterBlueprint'
import { RouteNotFoundError } from '../src/errors/RouteNotFoundError'
// The real HTTP event, reached by path: this package declares no dependency on `http-core`, and
// declaring one is a lockfile change. What a route middleware can read of its request is only worth
// asserting on the event an adapter really builds, whose `get()` asks the route for its parameters.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

type Middleware = (event: any, next: (event: any) => Promise<any>) => Promise<any>

const request = (path: string, options: { method?: HttpMethods, body?: Record<string, unknown> } = {}): IncomingHttpEvent => {
  const url = new URL(`http://localhost${path}`)

  return IncomingHttpEvent.create({
    ip: '127.0.0.1',
    url,
    body: options.body,
    method: options.method ?? HttpMethods.GET,
    queryString: url.search.replace(/^\?/, ''),
    source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
  })
}

const routerOf = (definitions: any[], extra: Record<string, unknown> = {}): Router<any, any> => Router.create({
  ...routerBlueprint.stone.router,
  definitions,
  ...extra
} as any)

describe('the parameters of a request, as a route middleware sees them', () => {
  it('reads the parameters of its own request, on the first request and on every one after it', async () => {
    // Replayed on the real router: the first request to a route answered `RouterError: Event is not
    // bound` to any `event.get()` made in its middleware, because the route is bound to the event
    // only after the middleware have run. The next ones were worse: the route kept the parameters of
    // the request before, so the middleware read somebody else's.
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => {
      seen.push([event.get('id'), event.getParam('id'), event.params.id])
      return await next(event)
    }
    const router = routerOf([{ path: '/users/:id', method: 'GET', middleware: [reader], handler: (event: any) => event.get('id') }])

    expect(await router.dispatch(request('/users/1'))).toBe('1')
    expect(await router.dispatch(request('/users/2'))).toBe('2')
    expect(await router.dispatch(request('/users/3'))).toBe('3')
    expect(seen).toEqual([['1', '1', '1'], ['2', '2', '2'], ['3', '3', '3']])
  })

  it('reads a route parameter before a body field of the same name, which is the caller\'s to choose', async () => {
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => { seen.push(event.get('id')); return await next(event) }
    const router = routerOf([{ path: '/users/:id', method: 'PUT', middleware: [reader], handler: (event: any) => event.get('id') }])

    expect(await router.dispatch(request('/users/7', { method: HttpMethods.PUT, body: { id: 'someone-else' } }))).toBe('7')
    expect(seen).toEqual(['7'])
  })

  it('gives each route the parameters of its own pattern, however a definition spells its paths', async () => {
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => { seen.push(event.get('id') ?? event.get('slug')); return await next(event) }
    const router = routerOf([
      { path: '/users/:id', method: 'GET', middleware: [reader], handler: () => 'user' },
      { path: ['/posts/:slug', '/articles/:slug'], method: 'GET', middleware: [reader], handler: () => 'post' }
    ])

    await router.dispatch(request('/users/4'))
    await router.dispatch(request('/posts/hello'))
    await router.dispatch(request('/articles/world'))
    await router.dispatch(request('/users/5'))

    expect(seen).toEqual(['4', 'hello', 'world', '5'])
  })

  it('reads them on the HEAD request the router derives from a GET route', async () => {
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => { seen.push(event.get('id')); return await next(event) }
    const router = routerOf([{ path: '/users/:id', method: 'GET', middleware: [reader], handler: () => 'ok' }])

    await router.dispatch(request('/users/9', { method: HttpMethods.HEAD }))

    expect(seen).toEqual(['9'])
  })

  it('reads the URL and the query of the request too', async () => {
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => {
      const route = event.getRoute()
      seen.push([route.query, route.path])
      return await next(event)
    }
    const router = routerOf([{ path: '/users/:id', method: 'GET', middleware: [reader], handler: () => 'ok' }])

    await router.dispatch(request('/users/9?page=2&sort=name'))

    expect(seen).toEqual([[{ page: '2', sort: 'name' }, '/users/9']])
  })

  it('lets a listener on ROUTED read them as well', async () => {
    const listeners: Array<(event: any) => unknown> = []
    const seen: unknown[] = []
    const router = routerOf(
      [{ path: '/users/:id', method: 'GET', handler: () => 'ok' }],
      { eventEmitter: { emit: async (e: any) => { if (e.type === RouteEvent.ROUTED) { seen.push(e.metadata.event.get('id')) } }, on: (_: string, l: any) => listeners.push(l), off: () => {} } }
    )

    await router.dispatch(request('/users/12'))

    expect(seen).toEqual(['12'])
  })

  describe('optional parameters and defaults', () => {
    const seen: unknown[] = []
    const reader: Middleware = async (event, next) => { seen.push(event.get('slug')); return await next(event) }

    beforeEach(() => { seen.length = 0 })

    it('answers undefined for an optional parameter the request did not carry, and the value when it did', async () => {
      const router = routerOf([{ path: '/posts/:slug?', method: 'GET', middleware: [reader], handler: (event: any) => event.get('slug') ?? 'none' }])

      expect(await router.dispatch(request('/posts'))).toBe('none')
      expect(await router.dispatch(request('/posts/hello'))).toBe('hello')
      expect(await router.dispatch(request('/posts'))).toBe('none')
      expect(seen).toEqual([undefined, 'hello', undefined])
    })

    it('answers the declared default for the one it did not carry', async () => {
      const router = routerOf([{ path: '/posts/:slug?', method: 'GET', defaults: { slug: 'latest' }, middleware: [reader], handler: (event: any) => event.get('slug') }])

      expect(await router.dispatch(request('/posts'))).toBe('latest')
      expect(await router.dispatch(request('/posts/hello'))).toBe('hello')
      expect(seen).toEqual(['latest', 'hello'])
    })
  })

  describe('route model binding', () => {
    // `:user@id` names the raw value `id` and the bound model `user`.
    const lookups: string[] = []
    const users: Record<string, unknown> = { 42: { name: 'Ada' } }
    const resolveUser = async (_key: string, value: unknown): Promise<unknown> => {
      lookups.push(String(value))
      return users[String(value)]
    }

    beforeEach(() => { lookups.length = 0 })

    it('hands the middleware the raw value and the handler the model, looking it up once', async () => {
      const seen: unknown[] = []
      const reader: Middleware = async (event, next) => {
        seen.push({ user: event.get('user'), id: event.get('id'), lookupsSoFar: lookups.length })
        return await next(event)
      }
      const router = routerOf([{
        path: '/users/:user@id',
        method: 'GET',
        bindings: { user: resolveUser },
        middleware: [reader],
        handler: (event: any) => ({ user: event.get('user'), id: event.get('id') })
      }])

      expect(await router.dispatch(request('/users/42'))).toEqual({ user: { name: 'Ada' }, id: '42' })
      expect(seen).toEqual([{ user: '42', id: '42', lookupsSoFar: 0 }])
      expect(lookups, 'one lookup per request, not one per step').toEqual(['42'])
    })

    it('looks no model up for a caller the middleware refuses', async () => {
      // The reason resolving a model is the step that waits: the lookup is a read of the data store,
      // and a guard has to be able to turn a caller away before it happens.
      const guard: Middleware = async (event, next) => {
        if (event.get('id') !== '42') { throw new Error('forbidden') }
        return await next(event)
      }
      const router = routerOf([{ path: '/users/:user@id', method: 'GET', bindings: { user: resolveUser }, middleware: [guard], handler: () => 'ok' }])

      await expect(router.dispatch(request('/users/7'))).rejects.toThrow('forbidden')
      expect(lookups).toEqual([])
      expect(await router.dispatch(request('/users/42'))).toBe('ok')
      expect(lookups).toEqual(['42'])
    })

    it('still answers a model that does not exist with a RouteNotFoundError, after the middleware ran', async () => {
      const ran: string[] = []
      const reader: Middleware = async (event, next) => { ran.push(event.get('id')); return await next(event) }
      const router = routerOf([{ path: '/users/:user@id', method: 'GET', bindings: { user: resolveUser }, middleware: [reader], handler: () => 'ok' }])

      await expect(router.dispatch(request('/users/404'))).rejects.toBeInstanceOf(RouteNotFoundError)
      expect(ran).toEqual(['404'])
      expect(lookups).toEqual(['404'])
    })

    it('resolves the models of the string form (`Alias@method`) through the dependency resolver', async () => {
      const resolver = {
        resolve: (module: any) => typeof module === 'string'
          ? { resolveRouteBinding: async (key: string, value: unknown) => ({ alias: module, key, value }) }
          : new module()
      }
      const router = routerOf(
        [{ path: '/users/:user', method: 'GET', bindings: { user: 'users@resolveRouteBinding' }, handler: (event: any) => event.get('user') }],
        { dependencyResolver: resolver }
      )

      expect(await router.dispatch(request('/users/42'))).toEqual({ alias: 'users', key: 'user', value: '42' })
    })
  })

  describe('what it does not change', () => {
    it('still refuses two routes that share a method and a path', () => {
      expect(() => routerOf([
        { path: '/users/:id', method: 'GET', handler: () => 'a' },
        { path: '/users/:id', method: 'GET', handler: () => 'b' }
      ])).toThrow(RouterError)
    })

    it('still answers a route that is not found with a RouteNotFoundError, without running any middleware', async () => {
      const ran: string[] = []
      const reader: Middleware = async (event, next) => { ran.push('ran'); return await next(event) }
      const router = routerOf([{ path: '/users/:id', method: 'GET', middleware: [reader], handler: () => 'ok' }])

      await expect(router.dispatch(request('/nowhere'))).rejects.toBeInstanceOf(RouteNotFoundError)
      expect(ran).toEqual([])
    })

    it('still lets a kernel middleware peek at a parameter before routing, through findParam', async () => {
      const router = routerOf([{ path: '/users/:id', method: 'GET', handler: () => 'ok' }])

      await expect(router.findParam(request('/users/5'), 'id')).resolves.toBe('5')
    })

    it('still refuses an event that cannot say what its URI is', async () => {
      const router = routerOf([{ path: '/users/:id', method: 'GET', handler: () => 'ok' }])
      const event = request('/users/5') as any
      event.getUri = undefined

      await expect(router.dispatch(event)).rejects.toBeInstanceOf(RouterError)
    })
  })
})

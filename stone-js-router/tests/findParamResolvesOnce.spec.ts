import { Router } from '../src/Router'
import { routerBlueprint } from '../src/options/RouterBlueprint'
import { RouteNotFoundError } from '../src/errors/RouteNotFoundError'
// The real HTTP event, reached by path, as in `paramsBeforeRouteMiddleware.spec.ts`: this package
// declares no dependency on `http-core`, and what a middleware reads off its event is only worth
// asserting on the event an adapter really builds.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

type Middleware = (event: any, next: (event: any) => Promise<any>) => Promise<any>

const request = (path: string): IncomingHttpEvent => {
  const url = new URL(`http://localhost${path}`)

  return IncomingHttpEvent.create({
    ip: '127.0.0.1',
    url,
    method: HttpMethods.GET,
    queryString: url.search.replace(/^\?/, ''),
    source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
  })
}

describe('findParam, a peek that looks no model up', () => {
  // What happens, in order, to one request: the log is the evidence. `:user@id` names the raw value
  // `id` and the model `user`, which the resolver reads from a data store (here a counter).
  const log: string[] = []
  const users: Record<string, unknown> = { 42: { name: 'Ada' }, 7: { name: 'Grace' } }

  const resolveUser = async (_key: string, value: unknown): Promise<unknown> => {
    log.push(`lookup:${String(value)}`)
    return users[String(value)]
  }

  const guard: Middleware = async (event, next) => {
    log.push(`guard:${JSON.stringify(event.get('user'))}`)
    return await next(event)
  }

  /** A router whose route has a model binding, and the middleware it was given. */
  const makeRouter = (middleware: (router: () => Router<any, any>) => Middleware[]): Router<any, any> => {
    const router: Router<any, any> = Router.create({
      ...routerBlueprint.stone.router,
      definitions: [{
        path: '/users/:user@id',
        method: 'GET',
        bindings: { user: resolveUser },
        middleware: middleware(() => router),
        handler: (event: any) => { log.push('handler'); return event.get('user') }
      }]
    } as any)

    return router
  }

  /** A route middleware that peeks at a parameter, the way a rate limiter or a tenant check does. */
  const peekAt = (name: string, router: () => Router<any, any>): Middleware => async (event, next) => {
    log.push(`peek:${JSON.stringify(await router().findParam(event, name))}`)
    return await next(event)
  }

  beforeEach(() => { log.length = 0 })

  it('does not look the model up for a route middleware that runs before the guard', async () => {
    // Replayed on the real router: the peek resolved the model itself, so the data store was read
    // before the guard had a say, and read again at dispatch.
    const router = makeRouter((r) => [peekAt('user', r), guard])

    await router.dispatch(request('/users/42'))

    expect(log).toEqual(['peek:"42"', 'guard:"42"', 'lookup:42', 'handler'])
  })

  it('looks the model up once for a route middleware that runs after the guard', async () => {
    const router = makeRouter((r) => [guard, peekAt('user', r)])

    await router.dispatch(request('/users/42'))

    expect(log).toEqual(['guard:"42"', 'peek:"42"', 'lookup:42', 'handler'])
  })

  it('looks the model up once, after the route middleware, for a kernel middleware that peeks before routing', async () => {
    const router = makeRouter(() => [guard])
    const event = request('/users/42')

    log.push(`kernel:${JSON.stringify(await router.findParam(event, 'user'))}`)
    const response = await router.dispatch(event)

    expect(log).toEqual(['kernel:"42"', 'guard:"42"', 'lookup:42', 'handler'])
    expect(response).toEqual({ name: 'Ada' })
  })

  it('answers the raw value of a bound parameter, under its name and under its alias', async () => {
    const router = makeRouter(() => [])
    const event = request('/users/42')

    await expect(router.findParam(event, 'user')).resolves.toBe('42')
    await expect(router.findParam(event, 'id')).resolves.toBe('42')
    expect(log).toEqual([])
  })

  it('leaves the raw value in place for the middleware that follows it and the model for the handler', async () => {
    // A route middleware reads the raw value of a bound parameter (that is the guarantee of the
    // router: the model is the handler's). A peek in the middle of the chain used to replace it by
    // the model for everyone after it.
    const reads: unknown[] = []
    // Two functions, not one twice: the router runs a middleware once however often it is listed.
    const before: Middleware = async (event, next) => { reads.push(event.get('user')); return await next(event) }
    const after: Middleware = async (event, next) => { reads.push(event.get('user')); return await next(event) }
    const router = makeRouter((r) => [before, peekAt('user', r), after])

    const response = await router.dispatch(request('/users/42'))

    expect(reads).toEqual(['42', '42'])
    expect(response).toEqual({ name: 'Ada' })
  })

  it('looks a model up once however many times, and however many parameters, a request peeks at', async () => {
    const router = makeRouter((r) => [peekAt('user', r), peekAt('id', r), peekAt('user', r)])
    const event = request('/users/42')

    await router.findParam(event, 'user')
    await router.findParam(event, 'id')
    await router.dispatch(event)

    expect(log.filter((entry) => entry.startsWith('lookup'))).toEqual(['lookup:42'])
  })

  it('looks one model up per request, on a router that serves several', async () => {
    const router = makeRouter((r) => [peekAt('user', r)])

    await router.dispatch(request('/users/42'))
    await router.dispatch(request('/users/7'))

    expect(log.filter((entry) => entry.startsWith('lookup'))).toEqual(['lookup:42', 'lookup:7'])
  })

  it('leaves a model that does not exist to the dispatch, which answers it with a RouteNotFoundError', async () => {
    const router = makeRouter((r) => [peekAt('user', r)])

    await expect(router.dispatch(request('/users/404'))).rejects.toBeInstanceOf(RouteNotFoundError)

    expect(log).toEqual(['peek:"404"', 'lookup:404'])
  })

  it('still resolves the models for getBoundRoute, which is the bound route by name', async () => {
    const router = makeRouter(() => [])

    const route = await router.getBoundRoute(request('/users/42'))

    expect(route.getParam('user')).toEqual({ name: 'Ada' })
    expect(route.getParam('id')).toBe('42')
  })

  describe('what a peek still answers', () => {
    const routerOf = (definition: Record<string, unknown>): Router<any, any> => Router.create({
      ...routerBlueprint.stone.router,
      definitions: [{ method: 'GET', handler: () => 'ok', ...definition }]
    } as any)

    it('answers the fallback for an optional parameter the request did not carry, the value when it did', async () => {
      const router = routerOf({ path: '/posts/:slug?' })

      await expect(router.findParam(request('/posts'), 'slug', 'none')).resolves.toBe('none')
      await expect(router.findParam(request('/posts/hello'), 'slug', 'none')).resolves.toBe('hello')
    })

    it('answers the declared default for the parameter the request did not carry', async () => {
      const router = routerOf({ path: '/posts/:slug?', defaults: { slug: 'latest' } })

      await expect(router.findParam(request('/posts'), 'slug')).resolves.toBe('latest')
    })

    it('answers the fallback when no route matches, and when the route has no such parameter', async () => {
      const router = routerOf({ path: '/posts/:slug' })

      await expect(router.findParam(request('/nowhere'), 'slug', 'none')).resolves.toBe('none')
      await expect(router.findParam(request('/posts/hello'), 'other', 'none')).resolves.toBe('none')
    })

    it('reads the parameters of its own event, never those of the one before', async () => {
      const router = routerOf({ path: '/users/:id' })

      await expect(router.findParam(request('/users/1'), 'id')).resolves.toBe('1')
      await expect(router.findParam(request('/users/2'), 'id')).resolves.toBe('2')
    })
  })
})

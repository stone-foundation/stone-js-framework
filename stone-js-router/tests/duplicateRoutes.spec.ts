import { SetupError, StoneApp, defineStoneApp } from '@stone-js/core'
import { Get } from '../src/decorators/Get'
import { Routing } from '../src/decorators/Routing'
import { EventHandler } from '../src/decorators/EventHandler'
import { defineRoutes } from '../src/blueprint/KernelUtils'
import { RouterError } from '../src/errors/RouterError'
import { routerBlueprint } from '../src/options/RouterBlueprint'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { TestClient } from '../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

/**
 * Two routes for the same method and path cannot both be held, and the router found out while it
 * was built, for the first event. The application started without a word, then every event failed,
 * the routes declared once and the health check included. What a duplicate is has not changed (the
 * router already refused exactly this); what changed is when, and how much is said.
 */

const Application = defineStoneApp({ name: 'DuplicateRoutes' }, [httpCoreBlueprint, routerBlueprint])

const start = async (...modules: unknown[]): Promise<TestClient> => {
  return await createTestApp({ modules: [Application, ...modules] as never, envFile: false })
}

/** The error the application refuses to start with, or `undefined` when it started. */
const startError = async (...modules: unknown[]): Promise<Error | undefined> => {
  return await start(...modules).then(() => undefined, (error: Error) => error)
}

const get = async (app: TestClient, url: string, method = 'GET'): Promise<unknown> => {
  return (await app.send(makeIncomingHttpEvent({ method, url }))).content
}

describe('a route declared twice stops the application at startup', () => {
  it('names both declarations by their name and their handler', async () => {
    class Reports { list (): unknown { return [] } }
    const routes = defineRoutes([
      [() => ({ n: 1 }), { path: '/reports', method: 'GET', name: 'reports.index' }],
      [Reports, { path: '/reports', method: 'GET', isClass: true, action: 'list' }]
    ] as never)

    const error = await startError(routes)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('Duplicate route detected for "GET./reports"')
    expect(error?.message).toContain('route "reports.index" (an anonymous function)')
    expect(error?.message).toContain('an unnamed route (Reports@list)')
  })

  it('finds a duplicate between two controllers, and the path it is held under', async () => {
    @EventHandler('/c')
    class First {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/tasks', { name: 'first.tasks' })
      list (): unknown { return [] }
    }

    @EventHandler('/c')
    class Second {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/tasks', { name: 'second.tasks' })
      list (): unknown { return [] }
    }

    @Routing()
    @StoneApp({ name: 'Controllers' })
    class Main {}

    const error = await startError(httpCoreBlueprint, Main, First, Second)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('GET./c/tasks')
    expect(error?.message).toContain('First@list')
    expect(error?.message).toContain('Second@list')
  })

  it('finds a route that a group and an outside declaration both put at the same path', async () => {
    const routes = defineRoutes([
      { path: '/api', children: [{ path: '/orders', method: 'GET', handler: () => 'grouped' }] },
      [() => 'outside', { path: '/api/orders', method: 'GET' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message).toContain('Duplicate route detected for "GET./api/orders"')
  })

  it('finds a duplicate through the global prefix, and not where the prefix tells two paths apart', async () => {
    const routes = defineRoutes([
      [() => 'one', { path: '/orders', method: 'GET' }],
      [() => 'two', { path: '/v1/orders', method: 'GET', prefix: false }],
      [() => 'three', { path: '/orders', method: 'GET', prefix: false }]
    ] as never)
    const prefixed = { stone: { router: { prefix: '/v1' } } }

    const error = await startError(prefixed, routes)

    expect(error?.message).toContain('"GET./v1/orders"')
    expect(error?.message.split('\n')).toHaveLength(1)
  })

  it('finds a method that one declaration lists and another repeats', async () => {
    const routes = defineRoutes([
      [() => 'both', { path: '/items', methods: ['GET', 'POST'] }],
      [() => 'again', { path: '/items', method: 'POST' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message).toContain('"POST./items"')
    expect(error?.message).not.toContain('"GET./items"')
  })

  it('reports every route that is declared twice, not only the first it finds', async () => {
    const routes = defineRoutes([
      [() => 1, { path: '/a', method: 'GET' }],
      [() => 2, { path: '/a', method: 'GET' }],
      [() => 3, { path: '/b', method: 'POST' }],
      [() => 4, { path: '/b', method: 'POST' }],
      [() => 5, { path: '/fine', method: 'GET' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message.split('\n')).toHaveLength(2)
    expect(error?.message).toContain('"GET./a"')
    expect(error?.message).toContain('"POST./b"')
    expect(error?.message).not.toContain('/fine')
  })

  it('does not tell two routes on two domains apart, because the router never did', async () => {
    // Measured on the base: the same method and path on two domains, or one declaration naming two
    // domains, starts and then answers every event with the same "Duplicate route" error, because the
    // collection is keyed by method and path alone. Refusing it at startup does not take a working
    // application away; it says so earlier. Holding such routes apart is a feature of the router, not
    // of this check.
    const routes = defineRoutes([
      [() => 'a', { path: '/home', method: 'GET', domain: 'a.example.test' }],
      [() => 'b', { path: '/home', method: 'GET', domain: 'b.example.test' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message).toContain('Duplicate route detected for "GET./home"')
    expect(error?.message).toContain('an unnamed route on a.example.test')
    expect(error?.message).toContain('an unnamed route on b.example.test')
  })
})

describe('what is not a duplicate starts, and is served', () => {
  it('serves the same path for two methods, each by its own handler', async () => {
    const app = await start(defineRoutes([
      [() => 'read', { path: '/items', method: 'GET' }],
      [() => 'write', { path: '/items', method: 'POST' }],
      [() => 'ok', { path: '/healthy', method: 'GET' }]
    ] as never))

    expect(await get(app, '/items')).toBe('read')
    expect(await get(app, '/items', 'POST')).toBe('write')
    expect(await get(app, '/healthy')).toBe('ok')
  })

  it('lets an explicit HEAD route stand next to the GET one, which derives its own', async () => {
    const app = await start(defineRoutes([
      [() => 'get', { path: '/items', method: 'GET' }],
      [() => 'head', { path: '/items', method: 'HEAD' }]
    ] as never))

    expect(await get(app, '/items')).toBe('get')
    expect(await get(app, '/items', 'HEAD')).toBe('head')
  })

  it('serves what a group declares, once the check has read the same definitions', async () => {
    // The check lists the routes with the mapper the router uses: it must leave the definitions as
    // it found them, or the router would build its routes from a group merged twice.
    const app = await start(defineRoutes([
      { path: '/api', children: [{ path: '/orders', method: 'GET', handler: () => 'grouped' }] },
      [() => 'ok', { path: '/healthy', method: 'GET' }]
    ] as never))

    expect(await get(app, '/api/orders')).toBe('grouped')
    expect(await get(app, '/api/api/orders')).not.toBe('grouped')
    expect(await get(app, '/healthy')).toBe('ok')
  })

  it('starts an application that declares no route', async () => {
    await expect(start()).resolves.toBeDefined()
  })
})

describe('what the check leaves to the router', () => {
  it('says nothing when a configuration is marked live, which rewrites the blueprint for each event', async () => {
    // A live configuration runs again for every event and may replace the routes, so the definitions
    // known at startup are not a verdict. The router keeps its own check, as it always did.
    const live = { stone: { liveConfigurations: [() => {}] } }
    const routes = defineRoutes([
      [() => 1, { path: '/a', method: 'GET' }],
      [() => 2, { path: '/a', method: 'GET' }]
    ] as never)

    await expect(start(live, routes)).resolves.toBeDefined()
  })

  it('stops an application whose definition is not a route, as the router would on its first event', async () => {
    const error = await startError(defineRoutes([{ path: '/nowhere', method: 'GET' }] as never))

    expect(error).toBeInstanceOf(RouterError)
    expect(error?.message).toContain('Route definition must have one of the following')
  })
})

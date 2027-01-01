import { z } from 'zod'
import { Config } from '@stone-js/config'
import { Resource } from '../src/Resource'
import { refuseUnregisteredResources } from '../src/hooks/refuseUnregisteredResources'
import { Returns } from '../src/decorators/Returns'
import { Resources } from '../src/decorators/Resources'
import { defineResource } from '../src/defineResource'
import { ApiResource } from '../src/decorators/ApiResource'
import { resourcesBlueprint } from '../src/options/ResourcesBlueprint'
import { IBlueprint, SetupError, StoneApp, defineConfig, defineStoneApp } from '@stone-js/core'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing`, `router` or `http-core`, and declaring one is a lockfile change.
import { Get } from '../../stone-js-router/src/decorators/Get'
import { Routing } from '../../stone-js-router/src/decorators/Routing'
import { EventHandler } from '../../stone-js-router/src/decorators/EventHandler'
import { defineRoutes } from '../../stone-js-router/src/blueprint/KernelUtils'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { TestClient, TestResponse } from '../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

/**
 * A route names the resource that shapes its answer (`resource: 'user'`, `@Returns('user')`) and the
 * name is looked up in `stone.resources.registry` when a request reaches the route. A name nobody
 * registered was a `TypeError` at that moment: the application started and answered 500 to the first
 * caller. Whether a name resolves is known when the application starts, so it is refused there, and
 * what an application may still register later (an `afterConfigure`, a live configuration) is not
 * refused.
 */

interface User { id: number, name: string, passwordHash: string }

const ada: User = { id: 1, name: 'Ada', passwordHash: 'do-not-leak' }
const user = defineResource<User>({ schema: z.object({ id: z.number(), name: z.string() }) })

const Application = defineStoneApp({ name: 'Names' }, [httpCoreBlueprint, routerBlueprint, resourcesBlueprint])

const start = async (...modules: unknown[]): Promise<TestClient> => {
  return await createTestApp({ modules: [Application, ...modules] as never, envFile: false })
}

/** The error the application refuses to start with, or `undefined` when it started. */
const startError = async (...modules: unknown[]): Promise<Error | undefined> => {
  return await start(...modules).then(() => undefined, (error: Error) => error)
}

const get = async (app: TestClient, url = '/users/1'): Promise<TestResponse> => {
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url }))
}

const registry = (entries: Record<string, unknown>): unknown => ({ stone: { resources: { registry: entries } } })

const show = (resource: unknown): unknown => defineRoutes([[() => ada, { path: '/users/:id', method: 'GET', resource }]] as never)

describe('a route that names a resource nobody registered stops the application at startup', () => {
  it('names the route, the name that is asked for and the names that exist', async () => {
    const error = await startError(registry({ user, admin: user }), show('usr'))

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('GET /users/:id names `resource: \'usr\'`')
    expect(error?.message).toContain('Registered: admin, user.')
    expect(error?.message).toContain('@ApiResource')
  })

  it('says so when no resource is registered at all', async () => {
    const error = await startError(show('user'))

    expect(error?.message).toContain('No resource is registered.')
  })

  it('does not list a long registry in full', async () => {
    const names = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`res${String(index).padStart(2, '0')}`, user]))

    const error = await startError(registry(names), show('missing'))

    expect(error?.message).toContain('res00, res01')
    expect(error?.message).toContain('res11, and 3 more.')
    expect(error?.message).not.toContain('res12')
  })

  it('names every route that asks for one, the ones inside a group included, with the group path', async () => {
    const routes = defineRoutes([
      { path: '/api', resource: 'groupResource', children: [{ path: '/users', method: 'GET', handler: () => 1 }, { path: '/admins', methods: ['GET', 'HEAD'], handler: () => 2 }] },
      [() => 3, { path: '/me', method: 'GET', resource: 'meResource' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message).toContain('GET /api/users names `resource: \'groupResource\'`')
    expect(error?.message).toContain('GET, HEAD /api/admins names `resource: \'groupResource\'`')
    expect(error?.message).toContain('GET /me names `resource: \'meResource\'`')
  })

  it('reads a route that names no method as the GET the router makes of it, and ignores what is not a definition', () => {
    // Read from the blueprint alone: the router refuses a `null` definition for its own reasons, and
    // this is about what the check itself reads.
    const blueprint = Config.create({
      stone: { router: { definitions: [null, 'users', 42, { path: '/users', handler: () => 1, resource: 'usr' }] } }
    })

    let error: Error | undefined
    try { refuseUnregisteredResources({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('GET /users names `resource: \'usr\'`')
    expect(error?.message).not.toContain('null')
  })

  it('reads a handler decorated with @Returns the way the route middleware does', async () => {
    @EventHandler('/c')
    class Users {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/users')
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Returns('usr')
      list (): unknown { return [ada] }

      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/health')
      health (): unknown { return { ok: true } }
    }

    @Routing()
    @Resources()
    @StoneApp({ name: 'Decorated' })
    class Main {}

    const error = await createTestApp({ modules: [httpCoreBlueprint, Main, Users] as never, envFile: false }).then(() => undefined, (cause: Error) => cause)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('GET /c/users carries `@Returns(\'usr\')`')
    expect(error?.message).not.toContain('/health')
  })

  it('reads the one handler of an application that has no route', () => {
    // An application that has no router and a `@Returns` on its handler is refused for that, before this
    // check runs (see `returnsNeedsTheRouter.spec.ts`). The check reads the handler on its own all the
    // same, for whoever registers it by itself, so it is exercised from the blueprint alone.
    class Single {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Returns('usr')
      handle (): unknown { return ada }
    }

    const blueprint = Config.create({ stone: { kernel: { eventHandler: { module: Single, isClass: true } } } })

    let error: Error | undefined
    try { refuseUnregisteredResources({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('The application handler carries `@Returns(\'usr\')`')
  })
})

describe('what resolves, or may still be registered, starts and shapes', () => {
  it('serves a route whose resource is registered by configuration, and leaves the private field out', async () => {
    // Registered the way the README does.
    const Registry = defineConfig((blueprint: IBlueprint) => {
      blueprint.set('stone.resources.registry', { user })
    })
    const app = await start(Registry, show('user'))

    expect((await get(app)).content).toEqual({ id: 1, name: 'Ada' })
  })

  it('serves a route whose resource is a class declared with @ApiResource', async () => {
    @ApiResource('user')
    class UserResource extends Resource<User> {
      schema (): unknown { return z.object({ id: z.number(), name: z.string() }) }
    }

    const app = await start(UserResource, show('user'))

    expect((await get(app)).content).toEqual({ id: 1, name: 'Ada' })
  })

  it('accepts a name an afterConfigure registers, which is complete before the first event', async () => {
    const Later = defineConfig({ afterConfigure: (blueprint: IBlueprint) => { blueprint.set('stone.resources.registry', { user }) } })
    const app = await start(Later, show('user'))

    expect((await get(app)).content).toEqual({ id: 1, name: 'Ada' })
  })

  it('leaves a name to the first request when a live configuration may register it, as it does for each event', async () => {
    const live = { stone: { liveConfigurations: [(blueprint: IBlueprint) => { blueprint.set('stone.resources.registry', { user }) }] } }
    const app = await start(live, show('user'))

    expect((await get(app)).content).toEqual({ id: 1, name: 'Ada' })
  })

  it('leaves a name that is unknown to the first request too, under a live configuration', async () => {
    const live = { stone: { liveConfigurations: [() => {}] } }
    const app = await start(live, show('nobody-registered-me'))

    expect((await get(app)).statusCode).toBe(500)
  })

  it('does not take a resource given as an object or as a class, or a route middleware that is skipped, for a name', async () => {
    class Inline extends Resource<User> {
      schema (): unknown { return z.object({ id: z.number() }) }
    }

    await expect(start(show(user))).resolves.toBeDefined()
    await expect(start(show(Inline))).resolves.toBeDefined()
    await expect(start(show(undefined))).resolves.toBeDefined()
    await expect(start({ stone: { router: { skipMiddleware: true } } }, show('nobody-reads-me'))).resolves.toBeDefined()
  })

  it('lets a route name its own resource where its group names another', async () => {
    const routes = defineRoutes([
      { path: '/api', resource: 'notRegistered', children: [{ path: '/users/:id', method: 'GET', resource: 'user', handler: () => ada }] }
    ] as never)

    const app = await start(registry({ user }), routes)

    expect((await get(app, '/api/users/1')).content).toEqual({ id: 1, name: 'Ada' })
  })

  it('words the whole refusal exactly: the routes, their groups, the names that exist and what to do', () => {
    // Read from the blueprint alone, so the message is the only thing under test.
    const names = Object.fromEntries(Array.from({ length: 13 }, (_, index) => [`res${String(index).padStart(2, '0')}`, user]))
    const blueprint = Config.create({
      stone: {
        resources: { registry: names },
        router: {
          definitions: [
            { path: '/api', children: [{ path: '/users//:id', methods: ['GET', 'HEAD'], handler: () => 1, resource: 'usr' }] },
            { path: '/me', method: 'POST', handler: () => 2, resource: 'me' },
            { path: '/health', handler: () => 3, resource: 'status' }
          ]
        }
      }
    })

    let error: Error | undefined
    try { refuseUnregisteredResources({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error?.message).toBe(
      'Some routes name a resource that is not registered, so each would answer 500 to every request:\n' +
      '  - GET, HEAD /api/users/:id names `resource: \'usr\'`.\n' +
      '  - POST /me names `resource: \'me\'`.\n' +
      '  - GET /health names `resource: \'status\'`.\n' +
      'Registered: res00, res01, res02, res03, res04, res05, res06, res07, res08, res09, res10, res11, and 1 more.\n' +
      'Register the name (`@ApiResource(\'name\')` on a resource class, or ' +
      '`blueprint.set(\'stone.resources.registry\', { name: … })`), or declare the resource inline on the route.'
    )
  })

  it('starts an application that declares no resource, with or without a route', async () => {
    await expect(start(defineRoutes([[() => 'ok', { path: '/healthy', method: 'GET' }]] as never))).resolves.toBeDefined()
    await expect(start()).resolves.toBeDefined()
  })
})

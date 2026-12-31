import { z } from 'zod'
import { Config } from '@stone-js/config'
import { refuseUnregisteredSchemas } from '../src/hooks/refuseUnregisteredSchemas'
import { IBlueprint, SetupError, StoneApp, defineConfig, defineStoneApp } from '@stone-js/core'
import { Validate } from '../src/decorators/Validate'
import { Validation } from '../src/decorators/Validation'
import { ValidationSchema } from '../src/decorators/ValidationSchema'
import { validationBlueprint } from '../src/options/ValidationBlueprint'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing`, `router` or `http-core`, and declaring one is a lockfile change.
import { Post } from '../../stone-js-router/src/decorators/Post'
import { Routing } from '../../stone-js-router/src/decorators/Routing'
import { EventHandler } from '../../stone-js-router/src/decorators/EventHandler'
import { defineRoutes } from '../../stone-js-router/src/blueprint/KernelUtils'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { TestClient, TestResponse } from '../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

/**
 * A route names its rule set (`validation: 'createOrder'`, `@Validate('createOrder')`) and the name
 * is looked up in `stone.validation.schemas` when a request reaches the route. A name nobody
 * registered was a `TypeError` at that moment: the application started and answered 500 to the first
 * caller. Whether a name resolves is known when the application starts, so it is refused there, and
 * what an application may still register later (an `afterConfigure`, a live configuration) is not
 * refused.
 */

/** A rule set the module accepts: anything with `validate`. It accepts a body that has a `title`. */
const rules = { body: { validate: (data: any) => typeof data?.title === 'string' ? { success: true, value: data } : { success: false, issues: [{ path: ['title'], message: 'title required' }] } } }

const Application = defineStoneApp({ name: 'Names' }, [httpCoreBlueprint, routerBlueprint, validationBlueprint])

const start = async (...modules: unknown[]): Promise<TestClient> => {
  return await createTestApp({ modules: [Application, ...modules] as never, envFile: false })
}

/** The error the application refuses to start with, or `undefined` when it started. */
const startError = async (...modules: unknown[]): Promise<Error | undefined> => {
  return await start(...modules).then(() => undefined, (error: Error) => error)
}

const post = async (app: TestClient, body: unknown, url = '/orders'): Promise<TestResponse> => {
  return await app.send(makeIncomingHttpEvent({ method: 'POST', url, body: body as never }))
}

const order = (validation: unknown): unknown => defineRoutes([[() => ({ placed: true }), { path: '/orders', method: 'POST', validation }]] as never)

describe('a route that names a rule set nobody registered stops the application at startup', () => {
  it('names the route, the name that is asked for and the names that exist', async () => {
    const registered = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', { createOrder: rules, createUser: rules }) })

    const error = await startError(registered, order('createOrdre'))

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('POST /orders names `validation: \'createOrdre\'`')
    expect(error?.message).toContain('Registered: createOrder, createUser.')
    expect(error?.message).toContain('@ValidationSchema')
  })

  it('says so when no rule set is registered at all', async () => {
    const error = await startError(order('createOrder'))

    expect(error?.message).toContain('No rule set is registered.')
  })

  it('does not list a long registry in full', async () => {
    const names = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`set${String(index).padStart(2, '0')}`, rules]))
    const registered = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', names) })

    const error = await startError(registered, order('missing'))

    expect(error?.message).toContain('set00, set01')
    expect(error?.message).toContain('set11, and 3 more.')
    expect(error?.message).not.toContain('set12')
  })

  it('names every route that asks for one, the ones inside a group included, with the group path', async () => {
    const routes = defineRoutes([
      { path: '/api', validation: 'groupSet', children: [{ path: '/orders', method: 'POST', handler: () => 1 }, { path: '/refunds', methods: ['POST', 'PUT'], handler: () => 2 }] },
      [() => 3, { path: '/users', method: 'POST', validation: 'userSet' }]
    ] as never)

    const error = await startError(routes)

    expect(error?.message).toContain('POST /api/orders names `validation: \'groupSet\'`')
    expect(error?.message).toContain('POST, PUT /api/refunds names `validation: \'groupSet\'`')
    expect(error?.message).toContain('POST /users names `validation: \'userSet\'`')
  })

  it('reads a route that names no method as the GET the router makes of it, and ignores what is not a definition', () => {
    // Read from the blueprint alone: the router refuses a `null` definition for its own reasons, and
    // this is about what the check itself reads.
    const blueprint = Config.create({
      stone: { router: { definitions: [null, 'orders', 42, { path: '/orders', handler: () => 1, validation: 'createOrdre' }] } }
    })

    let error: Error | undefined
    try { refuseUnregisteredSchemas({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('GET /orders names `validation: \'createOrdre\'`')
    expect(error?.message).not.toContain('null')
  })

  it('reads a handler decorated with @Validate the way the route middleware does', async () => {
    @EventHandler('/c')
    class Orders {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/orders')
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Validate('createOrdre')
      create (): unknown { return { placed: true } }

      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/refunds')
      refund (): unknown { return { refunded: true } }
    }

    @Routing()
    @Validation()
    @StoneApp({ name: 'Decorated' })
    class Main {}

    const error = await createTestApp({ modules: [httpCoreBlueprint, Main, Orders] as never, envFile: false }).then(() => undefined, (cause: Error) => cause)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('POST /c/orders carries `@Validate(\'createOrdre\')`')
    expect(error?.message).not.toContain('/refunds')
  })

  it('reads the one handler of an application that has no route', () => {
    // An application that has no router and a `@Validate` on its handler is refused for that, before this
    // check runs (see `validateNeedsTheRouter.spec.ts`). The check reads the handler on its own all the
    // same, for whoever registers it by itself, so it is exercised from the blueprint alone.
    class Single {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Validate('createOrdre')
      handle (): unknown { return { placed: true } }
    }

    const blueprint = Config.create({ stone: { kernel: { eventHandler: { module: Single, isClass: true } } } })

    let error: Error | undefined
    try { refuseUnregisteredSchemas({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('The application handler carries `@Validate(\'createOrdre\')`')
  })
})

describe('what resolves, or may still be registered, starts and validates', () => {
  it('serves a route whose rule set is registered by configuration, and refuses a body that fails it', async () => {
    // Registered the way the README does, here with a plain validator.
    const Schemas = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', { createOrder: rules }) })
    const app = await start(Schemas, order('createOrder'))

    expect((await post(app, { title: 'tea' })).content).toEqual({ placed: true })
    expect((await post(app, {})).content).not.toEqual({ placed: true })
  })

  it('serves the rule set the README shows: a zod schema registered by configuration and named on the route', async () => {
    const Rules = defineConfig((blueprint: IBlueprint) => {
      blueprint.set('stone.validation.schemas', { createOrder: { body: z.object({ title: z.string().min(1) }) } })
    })
    const app = await start(Rules, defineRoutes([[() => ({ placed: true }), { path: '/orders', method: 'POST', validation: 'createOrder' }]] as never))

    expect((await post(app, { title: 'tea' })).content).toEqual({ placed: true })
    expect((await post(app, { title: '' })).content).not.toEqual({ placed: true })
  })

  it('serves a route whose rule set is a class declared with @ValidationSchema', async () => {
    @ValidationSchema('createOrder')
    class CreateOrder { rules (): unknown { return rules } }

    const app = await start(CreateOrder, order('createOrder'))

    expect((await post(app, { title: 'tea' })).content).toEqual({ placed: true })
  })

  it('accepts a name an afterConfigure registers, which is complete before the first event', async () => {
    const Later = defineConfig({ afterConfigure: (blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', { createOrder: rules }) } })
    const app = await start(Later, order('createOrder'))

    expect((await post(app, { title: 'tea' })).content).toEqual({ placed: true })
  })

  it('leaves a name to the first request when a live configuration may register it, as it does for each event', async () => {
    const live = { stone: { liveConfigurations: [(blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', { createOrder: rules }) }] } }
    const app = await start(live, order('createOrder'))

    expect((await post(app, { title: 'tea' })).content).toEqual({ placed: true })
  })

  it('leaves a name that is unknown to the first request too, under a live configuration', async () => {
    const live = { stone: { liveConfigurations: [() => {}] } }
    const app = await start(live, order('nobody-registered-me'))

    expect((await post(app, { title: 'tea' })).statusCode).toBe(500)
  })

  it('does not take an inline rule set, or one the route middleware never reads, for a name', async () => {
    await expect(start(order(rules))).resolves.toBeDefined()
    await expect(start(order(undefined))).resolves.toBeDefined()
    await expect(start({ stone: { router: { skipMiddleware: true } } }, order('nobody-reads-me'))).resolves.toBeDefined()
  })

  it('lets a route name its own rule set where its group names another', async () => {
    const Schemas = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.validation.schemas', { createOrder: rules }) })
    const routes = defineRoutes([
      { path: '/api', validation: 'notRegistered', children: [{ path: '/orders', method: 'POST', validation: 'createOrder', handler: () => ({ placed: true }) }] }
    ] as never)

    const app = await start(Schemas, routes)

    expect((await post(app, { title: 'tea' }, '/api/orders')).content).toEqual({ placed: true })
  })

  it('words the whole refusal exactly: the routes, their groups, the names that exist and what to do', () => {
    // Read from the blueprint alone, so the message is the only thing under test.
    const names = Object.fromEntries(Array.from({ length: 13 }, (_, index) => [`set${String(index).padStart(2, '0')}`, rules]))
    const blueprint = Config.create({
      stone: {
        validation: { schemas: names },
        router: {
          definitions: [
            { path: '/api', children: [{ path: '/orders//:id', methods: ['PUT', 'PATCH'], handler: () => 1, validation: 'ord' }] },
            { path: '/me', method: 'GET', handler: () => 2, validation: 'me' },
            { path: '/health', handler: () => 3, validation: 'status' }
          ]
        }
      }
    })

    let error: Error | undefined
    try { refuseUnregisteredSchemas({ blueprint } as never) } catch (e) { error = e as Error }

    expect(error?.message).toBe(
      'Some routes name a validation rule set that is not registered, so each would answer 500 to every request:\n' +
      '  - PUT, PATCH /api/orders/:id names `validation: \'ord\'`.\n' +
      '  - GET /me names `validation: \'me\'`.\n' +
      '  - GET /health names `validation: \'status\'`.\n' +
      'Registered: set00, set01, set02, set03, set04, set05, set06, set07, set08, set09, set10, set11, and 1 more.\n' +
      'Register the name (`@ValidationSchema(\'name\')` on a schema class, or ' +
      '`blueprint.set(\'stone.validation.schemas\', { name: { … } })`), or declare the rules inline on the route.'
    )
  })

  it('starts an application that declares no validation, with or without a route', async () => {
    await expect(start(defineRoutes([[() => 'ok', { path: '/healthy', method: 'GET' }]] as never))).resolves.toBeDefined()
    await expect(start()).resolves.toBeDefined()
  })
})

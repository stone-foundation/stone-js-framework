import { createTestApp, TestClient } from '@stone-js/testing'
import { defineConfig, defineErrorHandler, defineMiddleware, defineStoneApp, IncomingEvent } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'
import { validationBlueprint } from '@stone-js/validation'
import { authBlueprint } from '@stone-js/auth'
import { authzBlueprint, defineAbility } from '@stone-js/authz'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineRoutes, keyRoutingBlueprint, routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cleanRecipes, extractRecipes, isSpecRecipe, loadRecipe, LoadedRecipe, RECIPES_ROOT, skillNames } from './skillRecipeHarness'

/**
 * The skills teach by example, so the examples are run.
 *
 * Every fenced block of a skill that says `recipe=<name>` is written to disk exactly as the skill
 * shows it, imported like application code, and booted in a real kernel with `createTestApp`. The
 * assertions below are the claims the skill makes about that block. A skill that teaches something
 * the framework does not do fails here, and a recipe nobody tests fails too.
 */

const SKILLS = [
  'stone-js',
  'stone-js-routing',
  'stone-js-config',
  'stone-js-handlers-and-events',
  'stone-js-validation-and-errors',
  'stone-js-auth',
  'stone-js-testing',
  'stone-js-build-and-cli',
  'stone-js-common-errors'
].filter(name => skillNames().includes(name))

const declared = extractRecipes(SKILLS)
const handled = new Set<string>()

interface Reply { status: number | undefined, body: any, raw: any }

/** Boot the recipe's own modules in a real kernel, and give back a way to ask it questions. */
async function boot (skill: string, name: string, extra: { modules?: unknown[], bindings?: Record<string, unknown>, only?: string[], except?: string[] } = {}): Promise<{
  app: TestClient
  loaded: LoadedRecipe
  ask: (method: string, url: string, body?: Record<string, unknown>, headers?: Record<string, string>) => Promise<Reply>
}> {
  const recipe = declared.find(candidate => candidate.skill === skill && candidate.name === name)
  if (recipe === undefined) { throw new Error(`No recipe ${skill}/${name} in the skills.`) }

  const loaded = await loadRecipe(recipe)
  // A recipe may show two applications side by side: `only` and `except` pick the exports to boot.
  const picked = Object.values(loaded.exports).flatMap(exported => Object.entries(exported))
    .filter(([exportName]) => (extra.only === undefined || extra.only.includes(exportName)) && !(extra.except ?? []).includes(exportName))
    .map(([, value]) => value)
    .filter(value => value !== undefined)
  const app = await createTestApp({
    envFile: false,
    modules: [...picked, ...(extra.modules ?? [])] as any,
    bindings: extra.bindings as any
  })

  const ask = async (method: string, url: string, body?: Record<string, unknown>, headers?: Record<string, string>): Promise<Reply> => {
    const response: any = await app.send(makeIncomingHttpEvent({ method, url, body, headers }))
    let parsed: unknown
    try { parsed = response.json() } catch { parsed = response.content }
    return { status: response.statusCode, body: parsed, raw: response }
  }

  return { app, loaded, ask }
}

/** Declare the test of one recipe, and remember that it has one. */
function recipe (skill: string, name: string, check: () => Promise<void>): void {
  handled.add(`${skill}/${name}`)
  it(`${skill}: ${name}`, check)
}

afterAll(() => { cleanRecipes(SKILLS) })

describe('stone-js', () => {
  recipe('stone-js', 'ephemeral-service', async () => {
    const { ask } = await boot('stone-js', 'ephemeral-service')

    // A service is built again for every event: the counter never gets past one.
    expect((await ask('GET', '/count')).body).toEqual({ count: 1 })
    expect((await ask('GET', '/count')).body).toEqual({ count: 1 })
  })

  recipe('stone-js', 'event-accessors', async () => {
    const { app, ask } = await boot('stone-js', 'event-accessors')

    const reply = await ask('POST', '/users/42?title=from-query', { title: 'from-body', name: 'Ada' })
    expect(reply.body).toMatchObject({
      payload: { title: 'from-body', name: 'Ada' },
      id: '42',
      title: 'from-body', // the body wins over the query
      user: null
    })
    // `get('body')` is the field named body, so it is not the payload.
    expect(reply.body.field).toBeUndefined()

    // ... until the payload really has a field with that name, which is the whole point.
    expect((await ask('POST', '/users/42', { body: 'a field' })).body.field).toBe('a field')

    // A route parameter comes first, whatever the body says.
    const event = makeIncomingHttpEvent({ method: 'POST', url: '/users/42', body: { id: 'forged' } })
    event.setMetadataValue('locale', 'fr')
    const response: any = await app.send(event)
    expect(response.json()).toMatchObject({ id: '42', locale: 'fr' })
  })
})

describe('stone-js-routing', () => {
  recipe('stone-js-routing', 'routing-basics', async () => {
    const { ask } = await boot('stone-js-routing', 'routing-basics')

    expect((await ask('GET', '/tasks')).body).toEqual({ link: '/tasks/7?ref=mail' })
    expect((await ask('GET', '/tasks/42')).body).toEqual({ id: '42', requestPath: '/tasks/42', pattern: '/tasks/:id' })
    expect((await ask('GET', '/tasks/abc')).status).toBe(404) // the rule keeps it out

    expect((await ask('GET', '/tasks/page')).body).toEqual({ page: 1 }) // the default
    expect((await ask('GET', '/tasks/page/3')).body).toEqual({ page: 3 })
    expect((await ask('GET', '/tasks/page?n=9')).body).toEqual({ page: 1 }) // the query is not a parameter
    expect((await ask('GET', '/tasks/files/a/b/c.txt')).body).toEqual({ path: 'a/b/c.txt' })

    const created = await ask('POST', '/tasks', { title: 'x' })
    expect(created.status).toBe(201)
    expect(created.body).toEqual({ title: 'x' })

    expect((await ask('DELETE', '/tasks')).status).toBe(405) // the path exists, for other methods
    expect((await ask('GET', '/nothing')).status).toBe(404)
  })

  recipe('stone-js-routing', 'routing-forgotten-handler', async () => {
    const { ask } = await boot('stone-js-routing', 'routing-forgotten-handler')

    // The class is not an @EventHandler, so the route is never registered.
    expect((await ask('GET', '/hello')).status).toBe(404)
  })

  recipe('stone-js-routing', 'routing-find-param', async () => {
    const { ask } = await boot('stone-js-routing', 'routing-find-param')

    expect((await ask('GET', '/orgs/acme/tasks')).body).toEqual({ org: 'acme', paramBeforeRouting: null, param: 'acme' })
  })

  recipe('stone-js-routing', 'routing-groups', async () => {
    const { app, ask } = await boot('stone-js-routing', 'routing-groups')

    expect((await ask('GET', '/admin/stats')).body).toEqual({ staff: true })

    const onApiHost: any = await app.send(makeIncomingHttpEvent({ url: 'http://api.example.com/who' }))
    expect(onApiHost.json()).toEqual({ host: 'api.example.com' })
    const elsewhere: any = await app.send(makeIncomingHttpEvent({ url: 'http://www.example.com/who' }))
    expect(elsewhere.statusCode).toBe(404)
  })

  recipe('stone-js-routing', 'routing-key', async () => {
    const { app } = await boot('stone-js-routing', 'routing-key')
    const raw = (metadata: Record<string, unknown>): IncomingEvent => IncomingEvent.create({ source: { platform: 'test' } as any, metadata })

    const handled: any = await app.send(raw({ type: 'order.cancelled', data: { orderId: 9 } }))
    expect(handled.content).toEqual({ cancelled: 9, type: 'order.cancelled' })

    // strict: a key nobody handles fails the invocation instead of succeeding with nothing.
    await expect(app.send(raw({ type: 'order.unknown', data: {} }))).rejects.toThrow('The error handler for KeyRoutingError is not provided.')
  })

  it('stone-js-routing: the default extractor reads the key from the metadata of the raw event', async () => {
    const { loaded } = await boot('stone-js-routing', 'routing-key')
    const handlers = Object.values(loaded.exports['index.ts']).find((value: any) => value?.name === 'OrderHandlers')
    const app = await createTestApp({ envFile: false, modules: [defineStoneApp({ name: 'consumer' }, [keyRoutingBlueprint]), handlers] as any })

    const raw = IncomingEvent.create({ source: { platform: 'test' } as any, metadata: { 'detail-type': 'order.cancelled', detail: { orderId: 3 } } })
    expect(((await app.send(raw)) as any).content).toMatchObject({ cancelled: 3 })
  })

  recipe('stone-js-routing', 'routing-imperative', async () => {
    const { ask } = await boot('stone-js-routing', 'routing-imperative')

    expect((await ask('GET', '/hello')).body).toEqual({ hello: 'world' })
    expect((await ask('GET', '/hello/ada')).body).toEqual({ hello: 'ada' })
    expect((await ask('GET', '/stats')).body).toEqual({ hasRouter: true })
    expect((await ask('GET', '/reports/5')).body).toEqual({ report: '5' })
    expect((await ask('GET', '/v1/ping')).body).toBe('pong')
  })

  it('stone-js-routing: the kind of an imperative module is never inferred, and a pair is not a child', async () => {
    class Report { show (): string { return 'report' } }
    const factory = (): (() => string) => () => 'from the factory'
    const routes = defineRoutes([
      [Report as any, { path: '/class', method: 'GET', action: 'show' }], // no isClass
      [factory, { path: '/factory', method: 'GET' }], // no isFactory
      { path: '/group', children: [[() => 'child', { path: '/pair', method: 'GET' }] as any] }
    ])
    const app = await createTestApp({ envFile: false, modules: [defineStoneApp({ name: 'flags' }, [routerBlueprint, nodeHttpAdapterBlueprint]), routes] as any })
    const ask = async (url: string): Promise<any> => await app.send(makeIncomingHttpEvent({ url }))

    expect((await ask('/class')).statusCode).toBe(500)
    expect((await ask('/factory')).statusCode).toBe(200)
    expect((await ask('/factory')).json()).not.toBe('from the factory')
    expect((await ask('/group/pair')).statusCode).toBe(404)
  })
})

describe('stone-js-config', () => {
  recipe('stone-js-config', 'config-keys', async () => {
    process.env.TASKS_PAGE_SIZE = '50'
    try {
      const { ask } = await boot('stone-js-config', 'config-keys')
      expect((await ask('GET', '/settings')).body).toEqual({ pageSize: 50, beta: false })
    } finally {
      delete process.env.TASKS_PAGE_SIZE
    }
  })

  recipe('stone-js-config', 'config-imperative', async () => {
    const { ask } = await boot('stone-js-config', 'config-imperative')

    expect((await ask('GET', '/order')).body).toEqual({ order: ['sources', 'app', 'module', 'after'] })
  })

  recipe('stone-js-config', 'config-replaces-the-bucket', async () => {
    const wrong = await boot('stone-js-config', 'config-replaces-the-bucket')
    const refused = await wrong.ask('GET', '/docs')
    expect(refused.status).toBe(403)
    expect(JSON.stringify(refused.body)).toContain('no policy is registered under that name')

    // The same app without the configuration, and with a leaf written instead, keeps its policy.
    const without = await boot('stone-js-config', 'config-replaces-the-bucket', { except: ['WrongConfiguration'] })
    expect((await without.ask('GET', '/docs')).status).toBe(200)

    const leaf = defineConfig((blueprint) => { blueprint.set('stone.authz.resolveAbility', () => undefined) })
    const fixed = await boot('stone-js-config', 'config-replaces-the-bucket', { except: ['WrongConfiguration'], modules: [leaf] })
    expect((await fixed.ask('GET', '/docs')).status).toBe(200)
  })

  recipe('stone-js-config', 'config-activation', async () => {
    const declarative = await boot('stone-js-config', 'config-activation', { only: ['Application', 'TaskController'] })
    expect((await declarative.ask('POST', '/tasks', { title: '' })).status).not.toBe(200)
    expect((await declarative.ask('POST', '/tasks', { title: 'ok' })).status).toBe(200)

    const imperative = await boot('stone-js-config', 'config-activation', { only: ['ImperativeApplication', 'imperativeRoutes'] })
    expect((await imperative.ask('POST', '/tasks', { title: '' })).status).not.toBe(200)
    expect((await imperative.ask('POST', '/tasks', { title: 'ok' })).status).toBe(200)

    // Not activated: no error, and the declared validation is simply not run.
    const bare = defineStoneApp({ name: 'bare' }, [routerBlueprint, nodeHttpAdapterBlueprint])
    const silent = await boot('stone-js-config', 'config-activation', { only: ['imperativeRoutes'], modules: [bare] })
    expect((await silent.ask('POST', '/tasks', { title: '' })).status).toBe(200)
  })

  recipe('stone-js-config', 'config-live', async () => {
    const { ask } = await boot('stone-js-config', 'config-live')

    expect((await ask('GET', '/flags')).body).toEqual({ read: 1 })
    expect((await ask('GET', '/flags')).body).toEqual({ read: 2 })
  })
})

describe('stone-js-handlers-and-events', () => {
  recipe('stone-js-handlers-and-events', 'handlers-declarative', async () => {
    const { ask } = await boot('stone-js-handlers-and-events', 'handlers-declarative')

    expect((await ask('GET', '/tasks', undefined, { 'x-caller': 'ada' })).body).toEqual({ tasks: ['write the skill'], caller: 'ada' })
    expect((await ask('GET', '/tasks')).body).toMatchObject({ caller: 'anonymous' })
  })

  recipe('stone-js-handlers-and-events', 'handlers-missing-alias', async () => {
    const { ask } = await boot('stone-js-handlers-and-events', 'handlers-missing-alias')

    // Nothing is bound under `prices`, so the handler cannot even be built.
    expect((await ask('GET', '/prices')).status).toBe(500)
  })

  recipe('stone-js-handlers-and-events', 'handlers-no-router', async () => {
    const event = (job: string): IncomingEvent => IncomingEvent.create({ source: { platform: 'test' } as any, metadata: { job } })

    for (const [name, by] of [['ClassApplication', 'class'], ['functionApplication', 'function']]) {
      const { app } = await boot('stone-js-handlers-and-events', 'handlers-no-router', { only: [name] })
      expect(((await app.send(event('resize'))) as any).content).toEqual({ handled: 'resize', by })
    }
  })

  it('stone-js-handlers-and-events: an application with no router and no handler fails at startup', async () => {
    const empty = defineStoneApp({ name: 'empty' })

    await expect(createTestApp({ envFile: false, modules: [empty] as any })).rejects.toThrow('No main event handler found. Every Stone.js app must define one main event handler.')
  })

  recipe('stone-js-handlers-and-events', 'handlers-imperative', async () => {
    const { ask } = await boot('stone-js-handlers-and-events', 'handlers-imperative')

    expect((await ask('GET', '/ping/ada')).body).toEqual({ ping: 'ada' })
    expect((await ask('GET', '/ping')).body).toEqual({ ping: 'nobody' })
    expect((await ask('GET', '/tasks')).body).toEqual(['write the skill'])
    expect((await ask('GET', '/report')).body).toEqual({ count: 1 })
  })

  recipe('stone-js-handlers-and-events', 'lifecycle-hooks', async () => {
    const { loaded, ask } = await boot('stone-js-handlers-and-events', 'lifecycle-hooks', { except: ['trail'] })
    const trail: string[] = (loaded.exports['index.ts'] as any).trail

    await ask('GET', '/h/ok')
    await ask('GET', '/h/ok')
    expect(trail.filter(name => name === 'onStart')).toHaveLength(1) // once per process
    expect(trail.filter(name => name === 'onEvent')).toHaveLength(2) // every event
    const order = ['onStart', 'onInit', 'onBuildingIncomingEvent', 'onHandlingEvent', 'onEvent', 'onExecutingEventHandler', 'onPreparingResponse', 'onResponsePrepared', 'onEventHandled', 'onBuildingRawResponse']
    expect(trail.slice(0, order.length)).toEqual(order)
    expect(trail).not.toContain('onExecutingErrorHandler')

    trail.length = 0
    expect((await ask('GET', '/h/boom')).status).toBe(500)
    expect(trail).toContain('onExecutingErrorHandler')
  })

  recipe('stone-js-handlers-and-events', 'middleware-forms', async () => {
    const { ask } = await boot('stone-js-handlers-and-events', 'middleware-forms')

    // A function attached to a route, and the global middleware that runs before routing.
    expect((await ask('GET', '/m/open')).body).toMatchObject({ stamp: 'global', tag: 'function' })
    // Declared but attached nowhere: it never ran.
    expect((await ask('GET', '/m/open')).body.neverAttached).toBeUndefined()

    // Attached by alias, and short-circuiting.
    const refused = await ask('GET', '/m/staff')
    expect(refused.status).toBe(403)
    expect(refused.body).toEqual({ error: 'staff only' })
    expect((await ask('GET', '/m/staff', undefined, { 'x-staff': '1' })).body).toBe('welcome')
  })

  recipe('stone-js-handlers-and-events', 'middleware-imperative', async () => {
    const { ask } = await boot('stone-js-handlers-and-events', 'middleware-imperative')

    // `defineMiddleware` runs everywhere ...
    expect((await ask('GET', '/open')).body).toMatchObject({ stamp: 'every event' })
    expect((await ask('GET', '/staff', undefined, { 'x-staff': '1' })).body).toMatchObject({ stamp: 'every event' })
    // ... the function in the route only guards that route.
    expect((await ask('GET', '/open')).status).toBe(200)
    expect(await ask('GET', '/staff')).toMatchObject({ status: 403, body: { error: 'staff only' } })
  })

  it('stone-js-handlers-and-events: a route cannot name a function middleware by alias', async () => {
    const Application = defineStoneApp({ name: 'alias' }, [routerBlueprint, nodeHttpAdapterBlueprint])
    const registered = defineMiddleware(async (event: any, next: any) => await next(event), { alias: 'plain' })
    const routes = defineRoutes([[() => 'ok', { path: '/y', method: 'GET', middleware: ['plain'] }]])
    const app = await createTestApp({ envFile: false, modules: [Application, routes, registered] as any })
    const response: any = await app.send(makeIncomingHttpEvent({ url: '/y' }))

    expect(response.statusCode).toBe(500)
  })

  recipe('stone-js-handlers-and-events', 'providers-lifecycle', async () => {
    const { loaded, ask } = await boot('stone-js-handlers-and-events', 'providers-lifecycle', { except: ['calls'] })
    const calls = (loaded.exports['index.ts'] as any).calls

    expect((await ask('GET', '/p')).body).toEqual({ now: 'noon', zone: 'UTC' })
    expect((await ask('GET', '/p')).body).toEqual({ now: 'noon', zone: 'UTC' })
    // The container is per event, so each event registers and boots the providers again.
    expect(calls).toEqual({ classRegister: 2, classBoot: 2, factoryRegister: 2, factoryBoot: 2 })
  })
})

describe('stone-js-validation-and-errors', () => {
  recipe('stone-js-validation-and-errors', 'validation-routes', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'validation-routes')

    // The body, with its default applied and the parsed value published.
    expect((await ask('POST', '/tasks', { title: 'write' })).body).toEqual({ task: { title: 'write', done: false } })
    expect((await ask('POST', '/tasks', { title: '' })).status).not.toBe(200)
    expect((await ask('POST', '/tasks', {})).status).not.toBe(200)

    // A client cannot replace what was validated by sending a field of the same name through `get`.
    const forged = await ask('POST', '/tasks', { title: 'write', validatedBody: { title: 'FORGED' } })
    expect(forged.body).toEqual({ task: { title: 'write', done: false } })

    // A native schema on the query, a coerced parameter.
    expect((await ask('GET', '/tasks?page=2')).body).toEqual({ query: { page: 2 } })
    expect((await ask('GET', '/tasks?page=0')).status).not.toBe(200)
    expect((await ask('GET', '/tasks/12')).body).toEqual({ params: { id: 12 } })
    expect((await ask('GET', '/tasks/abc')).status).not.toBe(200)

    // A rule set by alias, built with the services it asks for.
    expect((await ask('POST', '/tasks/labelled', { tag: 'urgent' })).status).toBe(200)
    expect((await ask('POST', '/tasks/labelled', { tag: 'nope' })).status).not.toBe(200)

    // The decorator declares the same thing next to the method.
    expect((await ask('POST', '/tasks/decorated', { title: 'x' })).body).toEqual({ title: 'x', done: false })
    expect((await ask('POST', '/tasks/decorated', { title: '' })).status).not.toBe(200)

    // The middleware only checks: it publishes nothing.
    expect((await ask('POST', '/tasks/checked', { title: 'x' })).body).toEqual({ published: null })
    expect((await ask('POST', '/tasks/checked', { title: '' })).status).not.toBe(200)
  })

  it('stone-js-validation-and-errors: without a handler a failed validation is not a 4xx and not a leak', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'validation-routes')
    const refused = await ask('POST', '/tasks', { title: '' })

    expect(JSON.stringify(refused.body)).not.toContain('title')
  })

  it('stone-js-validation-and-errors: a Standard Schema object and a safeParse object are schemas', async () => {
    const standard = {
      '~standard': {
        version: 1,
        vendor: 'hand-written',
        validate: (value: any) => typeof value?.name === 'string' ? { value } : { issues: [{ message: 'name is required', path: ['name'] }] }
      }
    }
    const parsing = { safeParse: (value: any) => value?.age > 0 ? { success: true, data: value } : { success: false, error: { issues: [{ message: 'age must be positive', path: ['age'] }] } } }
    const Application = defineStoneApp({ name: 'engines' }, [routerBlueprint, nodeHttpAdapterBlueprint, validationBlueprint])
    const routes = defineRoutes([
      [() => 'ok', { path: '/standard', method: 'POST', validation: standard as never }],
      [() => 'ok', { path: '/parsing', method: 'POST', validation: parsing as never }]
    ])
    const app = await createTestApp({ envFile: false, modules: [Application, routes] as any })
    const status = async (url: string, body: Record<string, unknown>): Promise<number> => ((await app.send(makeIncomingHttpEvent({ method: 'POST', url, body }))) as any).statusCode

    expect(await status('/standard', { name: 'ada' })).toBe(200)
    expect(await status('/standard', {})).not.toBe(200)
    expect(await status('/parsing', { age: 3 })).toBe(200)
    expect(await status('/parsing', { age: 0 })).not.toBe(200)
  })

  recipe('stone-js-validation-and-errors', 'errors-declared', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'errors-declared')

    // A validation failure under the handler the application chose.
    const invalid = await ask('POST', '/orders', { sku: '' })
    expect(invalid.status).toBe(422)
    expect(invalid.body).toEqual({ errors: { 'body.sku': ['Too small: expected string to have >=1 characters'] } })

    // A domain error matched by the name of its class.
    expect(await ask('POST', '/orders', { sku: 'A1' })).toMatchObject({ status: 409, body: { error: 'out_of_stock', sku: 'A1' } })

    // The http-core errors, with the stable body.
    expect(await ask('GET', '/orders/missing')).toMatchObject({ status: 404, body: { error: 'Not Found' } })
    expect(await ask('GET', '/orders/limited')).toMatchObject({ status: 429, body: { error: 'Too Many Requests' } })

    // Anything else is a 500 that tells nothing.
    const broken = await ask('GET', '/orders/broken')
    expect(broken).toMatchObject({ status: 500, body: { error: 'Internal Server Error' } })
    expect(JSON.stringify(broken.body)).not.toContain('hunter2')

    // A client that wants text gets the reason phrase as text.
    const text = await ask('GET', '/orders/missing', undefined, { accept: 'text/html' })
    expect(text).toMatchObject({ status: 404, body: 'Not Found' })

    // An unknown route is a 404 with the same body.
    expect(await ask('GET', '/nothing')).toMatchObject({ status: 404, body: { error: 'Not Found' } })
  })

  it('stone-js-validation-and-errors: a handler for a parent class receives its children', async () => {
    const { loaded } = await boot('stone-js-validation-and-errors', 'errors-declared')
    const { Application, OrderController } = loaded.exports['index.ts'] as any
    const parent = defineErrorHandler((error: Error) => jsonHttpResponse({ caught: error.name }, 400), { error: 'IntegrationError' })
    const app = await createTestApp({ envFile: false, modules: [Application, OrderController, parent] as any })
    const response: any = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/orders', body: { sku: '' } }))

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ caught: 'ValidationError' })
  })

  recipe('stone-js-validation-and-errors', 'errors-default', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'errors-default')

    expect(await ask('GET', '/x/missing')).toMatchObject({ status: 404, body: { error: 'No such thing' } })
    expect(await ask('GET', '/x/broken')).toMatchObject({ status: 500, body: { error: 'Something went wrong.' } })
  })

  recipe('stone-js-validation-and-errors', 'errors-plain-value', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'errors-plain-value')

    // The failure is answered with a success status.
    expect((await ask('GET', '/x')).status).toBe(200)
  })

  recipe('stone-js-validation-and-errors', 'errors-imperative', async () => {
    const { ask } = await boot('stone-js-validation-and-errors', 'errors-imperative')

    expect(await ask('GET', '/stock')).toMatchObject({ status: 409, body: { error: 'out_of_stock', message: 'No stock for Z9' } })
    expect(await ask('GET', '/expired')).toMatchObject({ status: 410, body: { error: 'expired' } })
    expect(await ask('GET', '/locked')).toMatchObject({ status: 423, body: { error: 'locked' } })
  })
})

describe('stone-js-auth', () => {
  const SECRET = 'a-secret-that-is-long-enough-for-hmac-sha-256'
  beforeAll(() => { process.env.AUTH_SECRET = SECRET })
  afterAll(() => { delete process.env.AUTH_SECRET })

  const token = async (claims: Record<string, unknown>): Promise<Record<string, string>> => {
    const { Authenticator } = await import('@stone-js/auth')
    return { authorization: `Bearer ${await Authenticator.create({ secret: SECRET, issuer: 'tasks-api' }).sign(claims)}` }
  }

  recipe('stone-js-auth', 'auth-guards', async () => {
    const { ask } = await boot('stone-js-auth', 'auth-guards')
    const reader = await token({ sub: 'ada', scope: 'tasks:read' })
    const writer = await token({ sub: 'ada', scope: ['tasks:read', 'tasks:write'] })

    // Anonymous is fine where nothing is required.
    expect((await ask('GET', '/tasks/public')).body).toEqual({ user: null })

    // The route option: no token, then a token.
    expect(await ask('GET', '/tasks/me')).toMatchObject({ status: 401, body: { error: 'Authentication required.' } })
    expect((await ask('GET', '/tasks/me', undefined, reader)).body.user).toMatchObject({ sub: 'ada', iss: 'tasks-api' })

    // A bad token is a 401 even where nothing is required.
    const bad = { authorization: 'Bearer not.a.token' }
    expect(await ask('GET', '/tasks/public', undefined, bad)).toMatchObject({ status: 401, body: { error: 'Invalid or expired token.' } })
    const wrongSecret = await (await import('@stone-js/auth')).Authenticator.create({ secret: 'another-secret-that-is-long-enough-for-hmac', issuer: 'tasks-api' }).sign({ sub: 'eve' })
    expect((await ask('GET', '/tasks/me', undefined, { authorization: `Bearer ${wrongSecret}` })).status).toBe(401)

    // Scopes, as a string and as a list.
    expect((await ask('GET', '/tasks', undefined, reader)).status).toBe(200)
    expect((await ask('GET', '/tasks')).status).toBe(401)
    expect(await ask('POST', '/tasks', {}, reader)).toMatchObject({ status: 403, body: { error: 'Missing required scope(s): tasks:write.' } })
    expect((await ask('POST', '/tasks', {}, writer)).status).toBe(200)

    // The decorator and the guard say the same thing as the route option.
    expect((await ask('GET', '/tasks/stats', undefined, reader)).status).toBe(200)
    expect((await ask('GET', '/tasks/stats')).status).toBe(401)
    expect((await ask('POST', '/tasks/archive', {}, reader)).status).toBe(403)
    expect((await ask('POST', '/tasks/archive', {}, writer)).status).toBe(200)

    // A group's requirement reaches its routes.
    expect((await ask('GET', '/admin/stats')).status).toBe(401)
    expect((await ask('GET', '/admin/stats', undefined, reader)).status).toBe(403)
    expect((await ask('GET', '/admin/stats', undefined, await token({ sub: 'root', scope: 'admin' }))).status).toBe(200)

    // The authenticator service signs a token the application itself accepts.
    const issued = (await ask('POST', '/tasks/login')).body.token
    expect((await ask('GET', '/tasks/me', undefined, { authorization: `Bearer ${issued}` })).body.user).toMatchObject({ sub: 'ada', scope: 'tasks:read' })

    // The token is not read from the query string.
    expect((await ask('GET', `/tasks/me?authorization=${issued}`)).status).toBe(401)
  })

  recipe('stone-js-auth', 'authz-abilities', async () => {
    const { ask } = await boot('stone-js-auth', 'authz-abilities')
    const reader = await token({ sub: 'ada', role: 'reader' })
    const editor = await token({ sub: 'bob', role: 'editor' })
    const admin = await token({ sub: 'root', role: 'admin' })

    expect((await ask('GET', '/tasks')).status).toBe(200) // everybody reads

    // The guard.
    expect(await ask('DELETE', '/tasks/1', undefined, reader)).toMatchObject({ status: 403, body: { error: 'You are not allowed to delete Task.' } })
    expect((await ask('DELETE', '/tasks/1', undefined, admin)).status).toBe(200)
    expect((await ask('DELETE', '/tasks/1')).status).toBe(401) // auth: true comes first

    // The route data.
    expect(await ask('PUT', '/tasks/1', {}, reader)).toMatchObject({ status: 403, body: { error: 'Not allowed to update Task.' } })
    expect((await ask('PUT', '/tasks/1', {}, editor)).status).toBe(200)
    expect((await ask('PUT', '/tasks/1', {}, admin)).status).toBe(200)

    // The method data.
    expect((await ask('DELETE', '/tasks', undefined, editor)).status).toBe(403)
    expect((await ask('DELETE', '/tasks', undefined, admin)).status).toBe(200)

    // Without `auth: true`, an anonymous caller is refused by the ability alone: a 403, not a 401.
    expect((await ask('DELETE', '/tasks')).status).toBe(403)
  })

  it('stone-js-auth: authentication, then authorization, then validation', async () => {
    const { z } = await import('zod')
    const { loaded } = await boot('stone-js-auth', 'authz-abilities')
    const { Application } = loaded.exports['index.ts'] as any
    const routes = defineRoutes([
      [() => 'ok', { path: '/checked', method: 'POST', auth: true, authz: { action: 'update', subject: 'Task' }, validation: z.object({ title: z.string() }) }]
    ])
    const app = await createTestApp({ envFile: false, modules: [Application, routes, validationBlueprint] as any })
    const status = async (headers: Record<string, string> | undefined, body: Record<string, unknown>): Promise<number> =>
      ((await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/checked', body, headers }))) as any).statusCode

    expect(await status(undefined, {})).toBe(401) // not who they say: the payload is never read
    expect(await status(await token({ sub: 'ada', role: 'reader' }), {})).toBe(403) // may not: still not read
    expect(await status(await token({ sub: 'bob', role: 'editor' }), { title: 'ok' })).toBe(200)
    expect(await status(await token({ sub: 'bob', role: 'editor' }), {})).not.toBe(200) // allowed, then invalid
  })

  recipe('stone-js-auth', 'authz-policy', async () => {
    const { ask } = await boot('stone-js-auth', 'authz-policy')
    const ada = await token({ sub: 'ada' })

    expect((await ask('PUT', '/tasks/1', {}, ada)).status).toBe(200) // her own record
    expect(await ask('PUT', '/tasks/2', {}, ada)).toMatchObject({ status: 403, body: { error: "The policy 'task.update' denied this request." } })
    expect((await ask('PUT', '/tasks/1')).status).toBe(401)
  })

  it('stone-js-auth: a policy nobody registered denies, and a module nobody activated is open', async () => {
    const policyless = defineStoneApp({ name: 'policyless' }, [routerBlueprint, nodeHttpAdapterBlueprint, authBlueprint, authzBlueprint])
    const config = { stone: { auth: { secret: process.env.AUTH_SECRET, issuer: 'tasks-api' } } }
    const routes = defineRoutes([[() => 'ok', { path: '/tasks/:id', method: 'PUT', auth: true, authz: 'task.update' }]])
    const guarded = await createTestApp({ envFile: false, modules: [policyless, config, routes] as any })
    const refused: any = await guarded.send(makeIncomingHttpEvent({ method: 'PUT', url: '/tasks/1', headers: await token({ sub: 'ada' }) }))

    expect(refused.statusCode).toBe(403)
    expect(refused.json().error).toContain('no policy is registered under that name')

    // The same routes in an application that activates neither module: nothing is enforced.
    const bare = defineStoneApp({ name: 'bare' }, [routerBlueprint, nodeHttpAdapterBlueprint])
    const open = await createTestApp({ envFile: false, modules: [bare, routes] as any })
    const answered: any = await open.send(makeIncomingHttpEvent({ method: 'PUT', url: '/tasks/1' }))

    expect(answered.statusCode).toBe(200)
  })

  it('stone-js-auth: with @Auth written above @Authz everybody is refused, the admin included', async () => {
    const { loaded } = await boot('stone-js-auth', 'authz-abilities')
    const { TaskController } = loaded.exports['index.ts'] as any
    const resolveAbility = (user: any): any => defineAbility((can: any) => { if (user?.role === 'admin') { can('manage', 'all') } })
    const wrongOrder = defineStoneApp({ name: 'wrong' }, [routerBlueprint, nodeHttpAdapterBlueprint, authzBlueprint, authBlueprint])
    const config = { stone: { auth: { secret: process.env.AUTH_SECRET, issuer: 'tasks-api' }, authz: { resolveAbility } } }
    const status = async (blueprint: any): Promise<number> => {
      const app = await createTestApp({ envFile: false, modules: [blueprint, config, TaskController] as any })
      return ((await app.send(makeIncomingHttpEvent({ method: 'DELETE', url: '/tasks/1', headers: await token({ sub: 'root', role: 'admin' }) }))) as any).statusCode
    }

    expect(await status(wrongOrder)).toBe(403)
    expect(await status(defineStoneApp({ name: 'right' }, [routerBlueprint, nodeHttpAdapterBlueprint, authBlueprint, authzBlueprint]))).toBe(200)
  })

  recipe('stone-js-auth', 'authz-policy-imperative', async () => {
    const { ask } = await boot('stone-js-auth', 'authz-policy-imperative')
    const ada = await token({ sub: 'ada' })

    expect((await ask('PUT', '/tasks/1', {}, ada)).status).toBe(200)
    expect((await ask('PUT', '/tasks/2', {}, ada)).status).toBe(403)
    expect((await ask('PUT', '/tasks/1', {}, await token({ sub: 'grace' }))).status).toBe(403)
    expect((await ask('PUT', '/tasks/1')).status).toBe(401)
  })
})

// A skill about testing shows test files. They are imported while the suite is collected, so that their
// `describe` and `it` run here, each from inside its own recipe directory, where `app/` is discovered.
for (const spec of declared.filter(isSpecRecipe)) {
  handled.add(`${spec.skill}/${spec.name}`)

  describe(`${spec.skill}: ${spec.name} (the tests the skill shows)`, async () => {
    const original = process.cwd()
    beforeAll(() => { process.chdir(join(RECIPES_ROOT, spec.skill, spec.name)) })
    afterAll(() => { process.chdir(original) })

    await loadRecipe(spec)
  })
}

describe('stone-js-testing: what the skill says it cannot do', () => {
  it('bindings do not replace a class declared with @Service and an alias', async () => {
    const recipeDir = join(RECIPES_ROOT, 'stone-js-testing', 'testing-discovery', 'app')
    const load = async (file: string): Promise<Record<string, unknown>> => await import(/* @vite-ignore */ pathToFileURL(join(recipeDir, file)).href)
    const modules = [...Object.values(await load('Application.ts')), ...Object.values(await load('TaskService.ts')), ...Object.values(await load('TaskController.ts')), ...Object.values(await load('clock.ts'))]
    const app = await createTestApp({ envFile: false, modules: modules as any, bindings: { tasks: { list: () => ['a fake'] } } })
    const response: any = await app.send(makeIncomingHttpEvent({ url: '/tasks' }))

    // The fake is ignored: the real service answers.
    expect(response.json()).toEqual(['write the skill'])
  })
})

describe('stone-js-common-errors: the symptoms are real', () => {
  it('an application with no adapter answers with no status', async () => {
    const bare = defineStoneApp({ name: 'bare' }, [routerBlueprint])
    const routes = defineRoutes([[() => ({ ok: true }), { path: '/x', method: 'GET' }]])
    const app = await createTestApp({ envFile: false, modules: [bare, routes] as any })
    const response: any = await app.send(makeIncomingHttpEvent({ url: '/x' }))

    expect(response.statusCode).toBeUndefined()
    expect(response.content).toEqual({ ok: true })
  })

  it('a handler that writes the Blueprint changes what the next event reads', async () => {
    const Application = defineStoneApp({ name: 'leak' }, [routerBlueprint, nodeHttpAdapterBlueprint])
    const routes = defineRoutes([
      [({ blueprint }: any) => () => {
        const seen = blueprint.get('stone.leak.value', 'unset')
        blueprint.set('stone.leak.value', 'written by a handler')
        return { seen }
      }, { path: '/x', method: 'GET', isFactory: true }]
    ])
    const app = await createTestApp({ envFile: false, modules: [Application, routes] as any })
    const first: any = await app.send(makeIncomingHttpEvent({ url: '/x' }))
    const second: any = await app.send(makeIncomingHttpEvent({ url: '/x' }))

    expect(first.json()).toEqual({ seen: 'unset' })
    expect(second.json()).toEqual({ seen: 'written by a handler' })
  })
})

describe('the recipes of the skills', () => {
  it('are all tested, and every test belongs to a recipe', () => {
    const names = declared.map(entry => `${entry.skill}/${entry.name}`)
    expect(names.filter(name => !handled.has(name))).toEqual([])
    expect([...handled].filter(name => !names.includes(name))).toEqual([])
  })
})

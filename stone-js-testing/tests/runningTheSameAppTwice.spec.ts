/* eslint-disable @typescript-eslint/no-extraneous-class */

import { MetadataSymbol, StoneApp, StoneFactory, defineStoneApp, getBlueprint } from '@stone-js/core'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { Controller, Get, Post, Routing, defineRoutes, routerBlueprint } from '@stone-js/router'
import { TestClient } from '../src/TestClient'
import { makeIncomingHttpEvent } from '../src/http'
import { createTestApp } from '../src/createTestApp'
import { testAdapterBlueprint } from '../src/options/TestAdapterBlueprint'

/**
 * Booting the same application more than once in one process.
 *
 * A process with one adapter per protocol does it once per adapter (`stoneApp().run()` for the HTTP
 * adapter, then again for the WebSocket one), and so does anything that runs an application from
 * the same declaration more than once. The application is declared once (a decorated class, or the
 * blueprint `defineStoneApp` returns); each boot is a run that must start from that declaration and
 * leave it alone. When a run wrote into the declaration, the second boot registered every route a
 * second time and the FIRST application started answering 500 `Duplicate route detected` to every
 * request.
 *
 * Real applications, real router, real kernel, real events. Nothing here is mocked. Each test
 * declares its own classes: a test that left a trace in a shared class would make the next one fail
 * for a reason that is not its own.
 */

/**
 * Decorate a class the way a transformer does for the 2023-11 proposal: every decorator gets a
 * context, they all share one `metadata` object, and the class carries that object under
 * `Symbol.metadata`. The decorators are the real ones; only the syntax is spelled out, because the
 * typings of the decorators are the legacy ones, which the compiler refuses on this syntax in a package
 * that does not enable `experimentalDecorators` (and enabling it would change what the runtime emits).
 */
function decorate<T extends abstract new (...args: any[]) => unknown> (
  Class: T,
  decorators: { class?: unknown[], methods?: Record<string, unknown[]> }
): T {
  const metadata: Record<PropertyKey, unknown> = {}
  type Decorator = (target: unknown, context: unknown) => unknown

  for (const [name, list] of Object.entries(decorators.methods ?? {})) {
    for (const decorator of [...list].reverse()) {
      (decorator as Decorator)(Class.prototype[name], { kind: 'method', name, metadata, static: false, private: false })
    }
  }
  for (const decorator of [...(decorators.class ?? [])].reverse()) {
    (decorator as Decorator)(Class, { kind: 'class', name: Class.name, metadata })
  }

  Object.defineProperty(Class, MetadataSymbol, { value: metadata, configurable: true, writable: true })
  return Class
}

/** A controller and an application, decorated from scratch (a fresh class for every test). */
function declareApp (): { Application: any, Health: any } {
  const Health = decorate(class Health {
    constructor (private readonly container: any = {}) {}

    health (): unknown { return jsonHttpResponse({ ok: true }, 200) }

    hello (event: any): unknown { return jsonHttpResponse({ hello: event.getParam('name') }, 200) }

    mark (): unknown {
      // A write on the running blueprint, the way a configuration or a provider writes at boot.
      this.container.blueprint.set('stone.router.marker', 'set by the first app')
      return jsonHttpResponse({ marked: true }, 200)
    }

    marker (): unknown { return jsonHttpResponse({ marker: this.container.blueprint.get('stone.router.marker') ?? null }, 200) }
  }, {
    class: [Controller('/')],
    methods: { health: [Get('/health')], hello: [Get('/hello/:name')], mark: [Post('/mark')], marker: [Get('/marker')] }
  })

  const Application = decorate(class Application {}, {
    class: [Routing(), StoneApp({ name: 'SameClassTwice' }, [httpCoreBlueprint])]
  })

  return { Application, Health }
}

const reply = async (app: TestClient, method: string, url: string): Promise<{ status: number, body: any }> => {
  const response: any = await app.send(makeIncomingHttpEvent({ method, url }))
  return { status: response.statusCode, body: typeof response.content === 'string' ? JSON.parse(response.content) : response.content }
}

const get = async (app: TestClient, url: string): Promise<{ status: number, body: any }> => await reply(app, 'GET', url)

const post = async (app: TestClient, url: string): Promise<{ status: number, body: any }> => await reply(app, 'POST', url)

/** What a declaration holds, as text: functions and classes by name, everything else as it is. */
const describeDeclaration = (declaration: unknown): string =>
  JSON.stringify(declaration, (_key, value) => typeof value === 'function' ? `[function ${String(value.name)}]` : value)

/** Boot the way a process does: the application first, the adapter last, nothing else changed. */
const boot = async (...modules: unknown[]): Promise<TestClient> =>
  await StoneFactory.create({ modules: [...modules, testAdapterBlueprint] }).run<TestClient>()

describe('the same declarative application, booted more than once', () => {
  it('still answers on the first app after a second boot from the same class', async () => {
    const { Application, Health } = declareApp()
    const first = await boot(Application, Health)
    expect(await get(first, '/health')).toEqual({ status: 200, body: { ok: true } })

    const second = await boot(Application, Health)

    expect(await get(first, '/health')).toEqual({ status: 200, body: { ok: true } })
    expect(await get(second, '/health')).toEqual({ status: 200, body: { ok: true } })
    expect(await get(first, '/hello/Stone')).toEqual({ status: 200, body: { hello: 'Stone' } })
  })

  it('answers on every app after many boots, and does not register the routes again', async () => {
    const { Application, Health } = declareApp()
    const apps = [
      await boot(Application, Health),
      await boot(Application, Health),
      await boot(Application, Health),
      await boot(Application, Health)
    ]

    for (const app of apps) {
      expect(await get(app, '/health')).toEqual({ status: 200, body: { ok: true } })
    }
  })

  it('leaves the blueprint declared on the class as the decorators wrote it', async () => {
    const { Application, Health } = declareApp()
    const declared = describeDeclaration(getBlueprint(Application))

    await boot(Application, Health)
    await boot(Application, Health)
    await boot(Application, Health)

    expect(describeDeclaration(getBlueprint(Application))).toBe(declared)
  })

  it('answers when the apps boot at the same time', async () => {
    const { Application, Health } = declareApp()
    const apps = await Promise.all([boot(Application, Health), boot(Application, Health), boot(Application, Health)])

    for (const app of apps) {
      expect(await get(app, '/hello/parallel')).toEqual({ status: 200, body: { hello: 'parallel' } })
    }
  })

  it('does not show the next run what a running app wrote on its own blueprint', async () => {
    const { Application, Health } = declareApp()
    const first = await boot(Application, Health)
    expect(await get(first, '/marker')).toEqual({ status: 200, body: { marker: null } })
    expect(await post(first, '/mark')).toEqual({ status: 200, body: { marked: true } })
    expect(await get(first, '/marker')).toEqual({ status: 200, body: { marker: 'set by the first app' } })

    const second = await boot(Application, Health)

    expect(await get(second, '/marker')).toEqual({ status: 200, body: { marker: null } })
  })

  it('boots the same class through createTestApp as many times as a suite needs, and leaves its own blueprint alone', async () => {
    const { Application, Health } = declareApp()
    const declared = describeDeclaration(testAdapterBlueprint)

    const first = await createTestApp({ modules: [Application, Health], envFile: false })
    await createTestApp({ modules: [Application, Health], envFile: false })
    await createTestApp({ modules: [Application, Health], envFile: false })

    expect(await get(first, '/health')).toEqual({ status: 200, body: { ok: true } })
    expect(describeDeclaration(testAdapterBlueprint)).toBe(declared)
  })

  it('boots with createTestApp after the same class was booted by a factory, and the other way round', async () => {
    const { Application, Health } = declareApp()

    const byFactory = await boot(Application, Health)
    const byHarness = await createTestApp({ modules: [Application, Health], envFile: false })
    const again = await boot(Application, Health)

    for (const app of [byFactory, byHarness, again]) {
      expect(await get(app, '/health')).toEqual({ status: 200, body: { ok: true } })
    }
  })
})

describe.each([
  ['with its routes in the application blueprint', (routes: unknown) => [defineStoneApp({ name: 'ImperativeTwice' }, [httpCoreBlueprint, routerBlueprint, routes as any])]],
  ['with its routes in a module of their own', (routes: unknown) => [defineStoneApp({ name: 'ImperativeTwice' }, [httpCoreBlueprint, routerBlueprint]), routes]]
])('the same imperative application, %s, booted more than once', (_layout, makeApp) => {
  class ClassHandler { handle (): unknown { return jsonHttpResponse({ form: 'class' }, 200) } }
  const factoryHandler = (): (() => unknown) => () => jsonHttpResponse({ form: 'factory' }, 200)
  const functionHandler = (): unknown => jsonHttpResponse({ form: 'function' }, 200)

  const declare = (): unknown[] => makeApp(defineRoutes([
    [functionHandler, { path: '/function', method: 'GET' }],
    [factoryHandler, { path: '/factory', method: 'GET', isFactory: true }],
    [ClassHandler as any, { path: '/class', method: 'GET', isClass: true }]
  ]))

  it('answers on every app, whatever the form of the handler', async () => {
    const modules = declare()
    const first = await boot(...modules)
    const second = await boot(...modules)

    for (const app of [first, second]) {
      expect(await get(app, '/function')).toEqual({ status: 200, body: { form: 'function' } })
      expect(await get(app, '/factory')).toEqual({ status: 200, body: { form: 'factory' } })
      expect(await get(app, '/class')).toEqual({ status: 200, body: { form: 'class' } })
    }
  })

  it('leaves the blueprints it was declared with as they were', async () => {
    const modules = declare()
    const declared = describeDeclaration(modules)

    await boot(...modules)
    await boot(...modules)
    await boot(...modules)

    expect(describeDeclaration(modules)).toBe(declared)
  })

  it('answers when the apps boot at the same time', async () => {
    const modules = declare()
    const apps = await Promise.all([boot(...modules), boot(...modules), boot(...modules)])

    for (const app of apps) {
      expect(await get(app, '/function')).toEqual({ status: 200, body: { form: 'function' } })
    }
  })
})

describe('the same imperative application, with decorated controllers, booted more than once', () => {
  it('still answers on the first app, and leaves the application blueprint as it was', async () => {
    const { Health } = declareApp()
    const app = defineStoneApp({ name: 'ImperativeWithControllers' }, [httpCoreBlueprint, routerBlueprint])
    const declared = describeDeclaration(app)

    const first = await boot(app, Health)
    const second = await boot(app, Health)

    expect(await get(first, '/health')).toEqual({ status: 200, body: { ok: true } })
    expect(await get(second, '/health')).toEqual({ status: 200, body: { ok: true } })
    expect(describeDeclaration(app)).toBe(declared)
  })
})

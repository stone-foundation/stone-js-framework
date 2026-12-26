import { Policy } from '../src/decorators/Policy'
import { definePolicy, IPolicy } from '../src/policy'
import { createTestApp } from '@stone-js/testing'
import { authzBlueprint } from '../src/options/AuthzBlueprint'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { EventHandler, Get, defineRoutes, routerBlueprint } from '@stone-js/router'
import { defineConfig, defineStoneApp, IBlueprint, IncomingEvent } from '@stone-js/core'

/**
 * What each policy answered, in the order the requests asked. The policies below are real
 * `@Policy` classes, built by the container and enforced by the real router middleware: the log is
 * the only thing the test adds, so a count here is a count of what a request really ran.
 */
const ran: string[] = []
const verdicts = new Map<string, boolean>()
const gate = (name: string): boolean => {
  ran.push(name)
  return verdicts.get(name) ?? true
}

@Policy('policy.parent')
class ParentPolicy implements IPolicy {
  authorize (): boolean { return gate('policy.parent') }
}

@Policy('platform.operate')
class OperatePolicy implements IPolicy {
  authorize (): boolean { return gate('platform.operate') }
}

@Policy('audit')
class AuditPolicy implements IPolicy {
  authorize (): boolean { return gate('audit') }
}

/** The shape the Authorization page teaches: the group declares its gate, each route adds its own. */
@EventHandler('/', { authz: 'policy.parent' })
class AdminController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/name', { authz: 'platform.operate' })
  name (): string { return 'name' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/audited', { authz: ['platform.operate', 'audit'] })
  audited (): string { return 'audited' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/again', { authz: 'policy.parent' })
  again (): string { return 'again' }
}

const Application = defineStoneApp({ name: 'Policies' }, [httpCoreBlueprint, routerBlueprint])
/** The same application with the module enabled by its blueprint as well: the second way in. */
const ApplicationWithBlueprint = defineStoneApp({ name: 'PoliciesWithBlueprint' }, [httpCoreBlueprint, routerBlueprint, authzBlueprint])

const boot = async (modules: unknown[], application: unknown = Application): Promise<Awaited<ReturnType<typeof createTestApp>>> =>
  await createTestApp({ modules: [application, AdminController, ...modules] as any[], envFile: false })

/** The status a request ended on. A response nobody refused has no status until an adapter prepares it: that is a 200. */
const get = async (app: Awaited<ReturnType<typeof createTestApp>>, url: string, headers: Record<string, string> = {}): Promise<number> =>
  ((await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))).statusCode as number | undefined) ?? 200

beforeEach(() => {
  ran.length = 0
  verdicts.clear()
})

describe('every policy runs exactly once per request, however many are declared', () => {
  it('two @Policy classes: the group policy and the route policy run once each', async () => {
    const app = await boot([ParentPolicy, OperatePolicy])

    expect(await get(app, '/name')).toBe(200)
    expect(ran).toEqual(['policy.parent', 'platform.operate'])
  })

  it('three @Policy classes: a chain of three runs each gate once, in order', async () => {
    const app = await boot([ParentPolicy, OperatePolicy, AuditPolicy])

    expect(await get(app, '/audited')).toBe(200)
    expect(ran).toEqual(['policy.parent', 'platform.operate', 'audit'])
  })

  it('the order the classes are declared in changes nothing', async () => {
    const app = await boot([AuditPolicy, OperatePolicy, ParentPolicy])

    expect(await get(app, '/audited')).toBe(200)
    expect(ran).toEqual(['policy.parent', 'platform.operate', 'audit'])
  })

  it('a @Policy beside the module blueprint is two declarations of the module, and still one run', async () => {
    // The module enabled twice, by `authzBlueprint` and by the decorator: the arrays of both
    // blueprints concatenate, so anything that reads them naively sees the module twice.
    const ByHand = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.authz.policies', { 'platform.operate': { authorize: () => gate('platform.operate') } })
    })
    const app = await boot([ParentPolicy, ByHand], ApplicationWithBlueprint)

    expect(await get(app, '/name')).toBe(200)
    expect(ran).toEqual(['policy.parent', 'platform.operate'])
  })

  it('the same policy named by the group and by the route runs once', async () => {
    const app = await boot([ParentPolicy])

    expect(await get(app, '/again')).toBe(200)
    expect(ran).toEqual(['policy.parent'])
  })

  it('a refusal by the group policy answers once, and the route policy never runs', async () => {
    verdicts.set('policy.parent', false)
    const app = await boot([ParentPolicy, OperatePolicy, AuditPolicy])

    expect(await get(app, '/audited')).toBe(403)
    expect(ran).toEqual(['policy.parent'])
  })

  it('a refusal by the route policy answers after the group policy ran once, and later gates never run', async () => {
    verdicts.set('platform.operate', false)
    const app = await boot([ParentPolicy, OperatePolicy, AuditPolicy])

    expect(await get(app, '/audited')).toBe(403)
    expect(ran).toEqual(['policy.parent', 'platform.operate'])
  })
})

describe('a policy registered by hand', () => {
  /** The route that names it, and the application that registers it, both the imperative way. */
  const Routes = defineRoutes([
    [() => 'tenant area', { path: '/tenant', method: 'GET', authz: 'tenant.only' }]
  ])

  const bootWith = async (registered: unknown, bindings: Record<string, unknown> = {}): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
    const Registry = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.authz.policies', { 'tenant.only': registered })
    })

    return await createTestApp({
      modules: [ApplicationWithBlueprint, Routes, Registry] as any[],
      bindings: bindings as any,
      envFile: false
    })
  }

  it('accepts what definePolicy builds: the container hands it its services, and it decides', async () => {
    // The imperative counterpart of a policy class, registered where the Authorization page says
    // a policy registered by hand goes. It must be built like a class is, from the container.
    const tenantOnly = definePolicy(({ tenant }: { tenant: string }) => (event: IncomingEvent) => {
      ran.push('tenant.only')
      return (event as any).getHeader('x-tenant') === tenant
    })
    const app = await bootWith(tenantOnly, { tenant: 'acme' })

    expect(await get(app, '/tenant', { 'x-tenant': 'acme' })).toBe(200)
    expect(await get(app, '/tenant', { 'x-tenant': 'other' })).toBe(403)
    expect(ran).toEqual(['tenant.only', 'tenant.only'])
  })

  it('still accepts a class and an already-built policy', async () => {
    class TenantOnly implements IPolicy {
      authorize (): boolean { return gate('tenant.only') }
    }

    expect(await get(await bootWith(TenantOnly), '/tenant')).toBe(200)
    expect(await get(await bootWith({ authorize: () => gate('tenant.only') }), '/tenant')).toBe(200)
    expect(ran).toEqual(['tenant.only', 'tenant.only'])
  })

  it('says what is wrong when the registered value is not a policy, instead of a bare refusal', async () => {
    const app = await bootWith(definePolicy(() => 42 as any))
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tenant' }))

    expect(response.statusCode).toBe(403)
    expect(JSON.stringify(response.json())).toMatch(/not a policy/)
  })
})

import { runHealthChecks } from '../src/health'
import { HealthCheck } from '../src/decorators/HealthCheck'
import { HealthHandler, DEFAULT_HEALTH_PATH } from '../src/HealthHandler'
import { TelemetryRoutesMiddleware } from '../src/middleware/TelemetryRoutesMiddleware'

const blueprintWith = (health: unknown): any => ({
  get: (key: string, fallback?: unknown) => (key === 'stone.telemetry' ? { health } : fallback)
})

describe('answering the question a load balancer asks', () => {
  it('answers healthy with nothing registered, which is the truthful answer', async () => {
    // "Is this process up and routing?" It is, and nothing has claimed otherwise. A liveness probe is
    // worth having on its own.
    const response: any = await new HealthHandler({ blueprint: blueprintWith({}) }).handle({} as any)

    // `{ content, statusCode }`: the kernel's platform-neutral way to answer with a status, which the
    // platform's own resolver turns into an HTTP response or a CLI exit code.
    expect(response.statusCode).toBe(200)
    expect(response.content).toEqual({ status: 'healthy', checks: {} })
  })

  it('answers 503 when a dependency says no, and names it', async () => {
    // 503 is what a load balancer reads as "stop routing here"; the body is for the person who follows
    // up, and says which dependency.
    const checks = [
      { name: 'database', module: async () => true },
      { name: 'cache', module: async () => ({ healthy: false, detail: 'connection refused' }) }
    ]

    const response: any = await new HealthHandler({ blueprint: blueprintWith({ checks }) }).handle({} as any)

    expect(response.statusCode).toBe(503)
    expect(response.content.status).toBe('unhealthy')
    expect(response.content.checks.database.healthy).toBe(true)
    expect(response.content.checks.cache).toEqual({ healthy: false, detail: 'connection refused' })
  })

  it('reports a check that throws instead of stopping at it', async () => {
    // The point of a report is to name every dependency that is down, not the first one.
    const report = await runHealthChecks([
      { name: 'queue', module: () => { throw new Error('no broker') } },
      { name: 'disk', module: () => true }
    ])

    expect(report.checks.queue).toEqual({ healthy: false, detail: 'no broker' })
    expect(report.checks.disk.healthy).toBe(true)
  })

  it('fails a check that does not answer, rather than waiting with it', async () => {
    // A probe that hangs is worse than one that fails: the platform hangs with it.
    const report = await runHealthChecks(
      [{ name: 'slow', module: async () => await new Promise<boolean>(() => {}) }],
      undefined,
      20
    )

    expect(report.status).toBe('unhealthy')
    expect(report.checks.slow.detail).toMatch(/did not answer within 20ms/)
  })

  it('builds a class check through the container, so it can hold its own client', async () => {
    class DatabaseCheck {
      constructor (private readonly db: { ping: () => boolean }) {}
      check (): boolean { return this.db.ping() }
    }

    const report = await runHealthChecks(
      [{ name: 'database', module: DatabaseCheck, isClass: true }],
      () => new DatabaseCheck({ ping: () => true })
    )

    expect(report.checks.database.healthy).toBe(true)
  })
})

describe('publishing the probe', () => {
  const runMiddleware = async (health: unknown): Promise<any> => {
    const added: any[] = []
    const blueprint: any = {
      get: (key: string, fallback?: unknown) => (key === 'stone.telemetry' ? { health } : fallback),
      add: (key: string, value: unknown[]) => added.push([key, value])
    }
    await TelemetryRoutesMiddleware({ blueprint } as any, (async () => blueprint) as any)
    return added
  }

  const healthOf = (added: any[]): any =>
    added.flatMap(([, definitions]) => definitions).find((definition: any) => definition.name === 'telemetry.health')

  it('publishes /health by default', async () => {
    const added = await runMiddleware({})

    expect(added[0][0]).toBe('stone.router.definitions')
    expect(healthOf(added)).toMatchObject({ path: DEFAULT_HEALTH_PATH, method: 'GET', name: 'telemetry.health' })
  })

  it('answers wherever the application says', async () => {
    expect(healthOf(await runMiddleware({ path: '/_status' })).path).toBe('/_status')
  })

  it('publishes no probe when it is answered elsewhere', async () => {
    await expect(healthOf(await runMiddleware({ path: false }))).toBeUndefined()
  })

  it('keeps itself out of the published contract', async () => {
    // A contract describing `/health` tells a consumer nothing they can use.
    expect(healthOf(await runMiddleware({})).contract).toBe(false)
  })
})

describe('declaring a check', () => {
  it('registers itself and declares itself a service, so it can be injected', async () => {
    const { getBlueprint, getMetadata, SERVICE_KEY } = await import('@stone-js/core')

    @HealthCheck('database')
    class DatabaseCheck { check (): boolean { return true } }

    const declared: any = getBlueprint(DatabaseCheck as any)
    const service: any = getMetadata(DatabaseCheck as any, SERVICE_KEY as any, {})

    expect(declared.stone.telemetry.health.checks).toEqual([
      { name: 'database', module: DatabaseCheck, isClass: true }
    ])
    expect(service).toMatchObject({ singleton: true, isClass: true, alias: 'health:database' })
  })
})

describe('where the operational endpoints live, relative to the API version', () => {
  const definitionsOf = async (): Promise<any[]> => {
    const added: any[] = []
    const blueprint: any = {
      get: (key: string, fallback?: unknown) => (key === 'stone.telemetry' ? {} : fallback),
      add: (key: string, value: unknown[]) => added.push(...value as any[])
    }
    const { TelemetryRoutesMiddleware } = await import('../src/middleware/TelemetryRoutesMiddleware')
    await TelemetryRoutesMiddleware({ blueprint } as any, (async () => blueprint) as any)
    return added
  }

  it('both escape the router global prefix, because a load balancer knows no version', async () => {
    // Served under /v1, the probe answers 404 at /health where the platform looks, and moves to
    // /v2/health the day the API version does. A probe that changes address is a probe that goes
    // dark, and which build answers is a question about the process, not about one version of its
    // API.
    const definitions = await definitionsOf()

    expect(definitions).toHaveLength(2)
    definitions.forEach((definition) => expect(definition.prefix).toBe(false))
  })
})

describe('a check declared loosely still reports something a human can act on', () => {
  it('names a check after its class or function when it did not name itself', async () => {
    class QueueCheck { check (): boolean { return true } }
    function diskCheck (): boolean { return true }
    // An array element, so the arrow gets no inferred name and the fallback label is the only thing left.
    const [anonymous] = [(): boolean => true]

    const report = await runHealthChecks([
      { module: QueueCheck, isClass: true },
      { module: diskCheck },
      { module: anonymous }
    ])

    expect(Object.keys(report.checks)).toEqual(['QueueCheck', 'diskCheck', 'check'])
    expect(report.status).toBe('healthy')
  })

  it('builds a class check itself when nothing can build it for the caller', async () => {
    class DatabaseCheck { check (): boolean { return false } }

    // No container at all, and then a container that does not know the class: both end up building it.
    const withoutContainer = await runHealthChecks([{ name: 'db', module: DatabaseCheck, isClass: true }])
    const unknownToContainer = await runHealthChecks([{ name: 'db', module: DatabaseCheck, isClass: true }], () => undefined)

    expect(withoutContainer.checks.db).toEqual({ healthy: false })
    expect(unknownToContainer.checks.db).toEqual({ healthy: false })
  })

  it('hands a factory check the resolver, so the factory can reach what it needs', async () => {
    const resolved: unknown[] = []
    const resolver = (target: unknown): unknown => { resolved.push(target); return 'a client' }
    const factory = (resolve: (target: unknown) => unknown) => () => resolve('db') === 'a client'

    const report = await runHealthChecks([{ name: 'db', module: factory, isFactory: true }], resolver)

    expect(report.checks.db.healthy).toBe(true)
    expect(resolved).toEqual(['db'])
  })

  it('reads a check that answers nothing as healthy, since nothing claimed otherwise', async () => {
    const report = await runHealthChecks([
      { name: 'quiet', module: () => undefined },
      { name: 'null', module: () => null }
    ])

    expect(report.checks.quiet).toEqual({ healthy: true })
    expect(report.checks.null).toEqual({ healthy: true })
  })

  it('reads an answer that carries no verdict as healthy, rather than guessing a failure', async () => {
    const report = await runHealthChecks([{ name: 'odd', module: () => ({ detail: 'no verdict given' }) }])

    expect(report.checks.odd).toEqual({ healthy: true })
  })

  it('reports whatever a check threw, even when it is not an Error', async () => {
    const report = await runHealthChecks([{ name: 'raw', module: () => { throw 'plain string' } }])

    expect(report.checks.raw).toEqual({ healthy: false, detail: 'plain string' })
  })

  it('builds a class check through the container the handler was given', async () => {
    class DatabaseCheck { check (): boolean { return true } }
    const resolve = vi.fn(() => new DatabaseCheck())
    const container: any = { resolve }
    const checks = [{ name: 'database', module: DatabaseCheck, isClass: true }]

    const response: any = await new HealthHandler({ blueprint: blueprintWith({ checks }), container }).handle({} as any)

    expect(resolve).toHaveBeenCalledWith(DatabaseCheck, true)
    expect(response.statusCode).toBe(200)
  })

  it('answers healthy when the application configured no health bucket at all', async () => {
    const response: any = await new HealthHandler({ blueprint: blueprintWith(undefined) }).handle({} as any)

    expect(response.statusCode).toBe(200)
    expect(response.content).toEqual({ status: 'healthy', checks: {} })
  })

  it('names a declared check after its class when no name is given', async () => {
    const { getBlueprint } = await import('@stone-js/core')

    @HealthCheck()
    class CacheCheck { check (): boolean { return true } }

    const declared: any = getBlueprint(CacheCheck as any)

    expect(declared.stone.telemetry.health.checks[0].name).toBe('CacheCheck')
  })
})

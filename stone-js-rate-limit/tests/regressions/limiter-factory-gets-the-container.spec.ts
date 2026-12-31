import { Config } from '@stone-js/config'
import { MemoryRateLimiter } from '../../src/drivers/MemoryRateLimiter'
import { RateLimitManager } from '../../src/RateLimitManager'
import { RateLimitServiceProvider } from '../../src/RateLimitServiceProvider'
import { defaultKernelResolver, Logger, IncomingEvent, OutgoingResponse } from '@stone-js/core'

/**
 * A limiter that counts in a store the application owns (a table, a client the application already
 * built) needs that client, and the application's client lives in the container. The factory a
 * limiter is declared with is called with its configuration and nothing else, so the only way to
 * reach the container is to register the limiter by hand from a provider, which is the workaround
 * the module itself says does not survive.
 */
/** The manager of the container the kernel booted: the one place it lives, since nothing publishes it. */
const managerOf = (kernel: unknown): RateLimitManager => (kernel as { container: { make: (key: unknown) => RateLimitManager } }).container.make(RateLimitManager)

describe('a limiter declared with a factory', () => {
  it('receives the container it is built in, to reach the services of the application', async () => {
    const received: unknown[][] = []
    const blueprint = Config.create()
    blueprint.set('stone.providers', [{ module: RateLimitServiceProvider, isClass: true }])
    blueprint.set('stone.rateLimit', {
      default: 'owned',
      limiters: [{ name: 'owned', factory: (...args: unknown[]) => { received.push(args); return MemoryRateLimiter.create() } }]
    })
    Logger.init(blueprint)

    const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
    await kernel.onInit()
    await managerOf(kernel)?.hit('k', 1, 60_000)

    expect(received).toHaveLength(1)
    const container = received[0][1] as { make?: unknown } | undefined
    expect(typeof container?.make, 'the factory was called with its configuration only').toBe('function')
  })

  it('reaches a store the application registered, which is what the README example does', async () => {
    // The README shape: the limiter counts in a table the application built and registered as a
    // service, and the factory is where the two meet. The provider of the application and the
    // provider of this module run in the same container, in the order the blueprint lists them.
    const table = new Map<string, number>()
    const countInMyTable = async (store: Map<string, number>, key: string, limit: number, windowMs: number): Promise<{ allowed: boolean, resetAt: number }> => {
      const count = (store.get(key) ?? 0) + 1
      if (count > limit) { return { allowed: false, resetAt: windowMs } }
      store.set(key, count)
      return { allowed: true, resetAt: windowMs }
    }
    class TableProvider {
      constructor (private readonly container: any) {}
      register (): void { this.container.instance('table', table) }
    }
    const blueprint = Config.create()
    blueprint.set('stone.providers', [
      { module: TableProvider, isClass: true },
      { module: RateLimitServiceProvider, isClass: true }
    ])
    blueprint.set('stone.rateLimit', {
      default: 'table',
      limiters: [{
        name: 'table',
        factory: (_config: unknown, container: any) => {
          const store = container.make('table')
          return { hit: async (key: string, limit: number, windowMs: number) => await countInMyTable(store, key, limit, windowMs) }
        }
      }]
    })
    Logger.init(blueprint)

    const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
    await kernel.onInit()
    const manager = managerOf(kernel)

    await expect(manager?.hit('visitor', 1, 60_000)).resolves.toMatchObject({ allowed: true })
    await expect(manager?.hit('visitor', 1, 60_000)).resolves.toMatchObject({ allowed: false })
    expect(table.get('visitor')).toBe(1)
  })

  it('is given the container of the event it is built in, never one from an earlier event', async () => {
    // Each event has its own container, and so its own manager and its own limiters: a limiter built
    // for the second event reads the services of the second.
    const seen: string[] = []
    const run = async (label: string): Promise<void> => {
      class LabelProvider {
        constructor (private readonly container: any) {}
        register (): void { this.container.instance('label', label) }
      }
      const blueprint = Config.create()
      blueprint.set('stone.providers', [
        { module: LabelProvider, isClass: true },
        { module: RateLimitServiceProvider, isClass: true }
      ])
      blueprint.set('stone.rateLimit', {
        default: 'owned',
        limiters: [{ name: 'owned', factory: (_config: unknown, container: any) => { seen.push(container.make('label')); return MemoryRateLimiter.create() } }]
      })
      Logger.init(blueprint)
      const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
      await kernel.onInit()
      await managerOf(kernel)?.hit('k', 1, 60_000)
    }

    await run('first event')
    await run('second event')

    expect(seen).toEqual(['first event', 'second event'])
  })

  it('still builds a limiter from a factory that reads its configuration only', async () => {
    const blueprint = Config.create()
    blueprint.set('stone.providers', [{ module: RateLimitServiceProvider, isClass: true }])
    blueprint.set('stone.rateLimit', {
      default: 'mine',
      limiters: [{ name: 'mine', prefix: 'app:', factory: (config: { prefix?: string }) => ({ hit: async () => ({ allowed: true, resetAt: config.prefix?.length ?? 0 }) }) }]
    })
    Logger.init(blueprint)

    const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
    await kernel.onInit()

    await expect(managerOf(kernel)?.hit('k', 1, 60_000)).resolves.toEqual({ allowed: true, resetAt: 4 })
  })
})

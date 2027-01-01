import { describe, it, expect } from 'vitest'
import { StoneApp } from '../../src/decorators/StoneApp'
import { Listener } from '../../src/decorators/Listener'
import { StoneFactory } from '../../src/StoneFactory'
import { Subscriber } from '../../src/decorators/Subscriber'
import { defaultKernelResolver } from '../../src/resolvers'
import { defineStoneApp } from '../../src/blueprint/BlueprintUtils'
import { defineService } from '../../src/blueprint/KernelUtils'
import { IBlueprint, IContainer, ILogger } from '../../src/declarations'

/**
 * What a declaration promises is what the application does, and a failure says who failed.
 *
 * - A service declared as a factory with `singleton: false` was built once and shared: the option
 *   was read for classes and ignored for factories.
 * - A listener or a subscriber that failed was logged as `[object Object]`, which names nothing.
 *
 * Real `StoneFactory`, real decorators and `define*` helpers, a real kernel and container. The
 * logger is a real object that keeps what it is told.
 */

/** The smallest adapter that is still one: `run()` hands back the blueprint the run was built from. */
const adapter = {
  stone: {
    adapters: [{ platform: 'blueprint', default: true, resolver: (blueprint: unknown) => ({ run: async () => blueprint }) }]
  }
}

const app = (name: string): object => defineStoneApp(() => 'handled', { name })

/** A logger that keeps the errors it is told about. */
function recordingLogger (): { logger: ILogger, errors: string[] } {
  const errors: string[] = []
  const logger: ILogger = {
    info: () => {},
    debug: () => {},
    warn: () => {},
    error: (message: string) => { errors.push(message) }
  }
  return { logger, errors }
}

/** A kernel on the blueprint, started and booted the way an adapter does for an event. */
async function boot (blueprint: IBlueprint): Promise<IContainer> {
  const kernel = defaultKernelResolver<any, any>(blueprint)
  await kernel.onInit()
  await kernel.onHandlingEvent()
  return (kernel as any).container
}

describe('a service declared as a factory', () => {
  const countingFactory = (): (() => object) => {
    let built = 0
    return () => ({ built: ++built })
  }

  it('is built once and shared by default', async () => {
    const blueprint = await StoneFactory.create({
      modules: [app('SharedFactory'), defineService(countingFactory(), { alias: 'shared', isFactory: true }), adapter]
    }).run<IBlueprint>()
    const container = await boot(blueprint)

    expect(container.make('shared')).toBe(container.make('shared'))
  })

  it('is built each time it is asked for when it declares singleton: false', async () => {
    const blueprint = await StoneFactory.create({
      modules: [app('FreshFactory'), defineService(countingFactory(), { alias: 'fresh', singleton: false, isFactory: true }), adapter]
    }).run<IBlueprint>()
    const container = await boot(blueprint)

    const first = container.make<{ built: number }>('fresh')
    const second = container.make<{ built: number }>('fresh')

    expect(first).not.toBe(second)
    expect(second.built).toBe(first.built + 1)
  })

  it('keeps its other aliases when it is not a singleton', async () => {
    const blueprint = await StoneFactory.create({
      modules: [app('AliasedFactory'), defineService(countingFactory(), { alias: ['fresh', 'also-fresh'], singleton: false, isFactory: true }), adapter]
    }).run<IBlueprint>()
    const container = await boot(blueprint)

    expect(container.make('also-fresh')).not.toBe(container.make('fresh'))
  })
})

describe('a listener or a subscriber that fails', () => {
  it('is named in the log, not written as [object Object]', async () => {
    @Listener({ event: 'order.placed' })
    class SendReceipt { handle (): void { throw new Error('mail server is down') } }

    @Subscriber()
    class AuditTrail { subscribe (): void { throw new Error('audit store is down') } }

    @StoneApp({ name: 'FailingListeners' })
    class Application { handle (): string { return 'handled' } }

    const { logger, errors } = recordingLogger()
    const blueprint = await StoneFactory.create({
      modules: [Application, SendReceipt, AuditTrail, { stone: { logger: { resolver: () => logger } } }, adapter]
    }).run<IBlueprint>()

    const container = await boot(blueprint)
    await container.make<{ emit: (event: string) => Promise<void> }>('eventEmitter').emit('order.placed')

    const listenerLog = errors.find((message) => message.includes('mail server is down'))
    const subscriberLog = errors.find((message) => message.includes('audit store is down'))

    expect(listenerLog).toContain('SendReceipt')
    expect(listenerLog).toContain('order.placed')
    expect(subscriberLog).toContain('AuditTrail')
    expect(errors.join('\n')).not.toContain('[object Object]')
    expect(errors.join('\n')).not.toContain('occured')
  })

  it('is named by its event when it is a bare function, which has no name of its own', async () => {
    const { logger, errors } = recordingLogger()
    const blueprint = await StoneFactory.create({
      modules: [
        app('FailingFunction'),
        { stone: { logger: { resolver: () => logger }, listeners: [{ module: () => { throw new Error('boom') }, event: 'cart.emptied' }] } },
        adapter
      ]
    }).run<IBlueprint>()

    const container = await boot(blueprint)
    await container.make<{ emit: (event: string) => Promise<void> }>('eventEmitter').emit('cart.emptied')

    expect(errors.find((message) => message.includes('boom'))).toContain('cart.emptied')
  })
})

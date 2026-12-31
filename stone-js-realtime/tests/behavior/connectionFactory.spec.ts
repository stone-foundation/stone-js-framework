import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { RealtimeManager } from '../../src/RealtimeManager'
import { RealtimeError } from '../../src/errors/RealtimeError'
import type { Broadcaster } from '../../src/declarations'
import { MemoryBroadcaster } from '../../src/drivers/MemoryBroadcaster'
import { RealtimeServiceProvider } from '../../src/RealtimeServiceProvider'

/** The real provider, the real container, the real manager: only the broadcaster is the test's own. */
async function boot (container: Container, stone: Record<string, unknown>): Promise<Container> {
  container.instance('blueprint', Config.create({ stone } as any))
  await new RealtimeServiceProvider(container as any).register()
  return container
}

describe('a realtime connection the application builds itself', () => {
  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('is declared with a factory next to the others, and built on first use with its options and the container', async () => {
    const mine: Broadcaster = MemoryBroadcaster.create({ name: 'mine' })
    const factory = vi.fn((_config: unknown, _container: unknown) => mine)
    const container = await boot(Container.create(), {
      realtime: { default: 'mine', connections: [{ name: 'mine', prefix: 'app', factory }] }
    })

    // Lazy: nothing is built until the connection is asked for.
    expect(factory).not.toHaveBeenCalled()

    expect(container.make<Broadcaster>('realtime')).toBe(mine)
    expect(factory.mock.calls[0][0]).toMatchObject({ name: 'mine', prefix: 'app' })
    expect(factory.mock.calls[0][1]).toBe(container)
  })

  it('needs no driver, and wins over one', async () => {
    const mine: Broadcaster = MemoryBroadcaster.create({ name: 'mine' })
    const container = await boot(Container.create(), {
      realtime: { connections: [{ name: 'a', factory: () => mine }, { name: 'b', driver: 'redis', factory: () => mine }] }
    })

    const manager = container.make<RealtimeManager>('realtimeManager')
    expect(manager.connection('a')).toBe(mine)
    expect(manager.connection('b')).toBe(mine)
  })

  it('reaches the application services through the container it is given', async () => {
    const container = Container.create()
    container.instance('bus', 'nats')
    await boot(container, {
      realtime: { default: 'x', connections: [{ name: 'x', factory: (_c: unknown, c: any) => MemoryBroadcaster.create({ name: c.make('bus') }) }] }
    })

    expect(container.make<Broadcaster>('realtime').name).toBe('nats')
  })

  it('names the factory in the error when the driver is unknown and there is none', async () => {
    const error = await boot(Container.create(), { realtime: { connections: [{ name: 'x', driver: 'nats' }] } }).catch((e: unknown) => e) as Error

    expect(error).toBeInstanceOf(RealtimeError)
    expect(error.message).toContain('"nats"')
    expect(error.message).toContain('factory')
  })

  it('takes a connection with no driver as a memory one', async () => {
    const container = await boot(Container.create(), { realtime: { default: 'plain', connections: [{ name: 'plain' }] } })

    expect(container.make<Broadcaster>('realtime')).toBeInstanceOf(MemoryBroadcaster)
  })
})

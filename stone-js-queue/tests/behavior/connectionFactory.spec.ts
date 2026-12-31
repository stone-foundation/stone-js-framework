import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { JobRegistry } from '../../src/JobRegistry'
import { QueueManager } from '../../src/QueueManager'
import { QueueError } from '../../src/errors/QueueError'
import type { QueueConnection } from '../../src/declarations'
import { MemoryQueue } from '../../src/drivers/MemoryQueue'
import { QueueServiceProvider } from '../../src/QueueServiceProvider'

/** The real provider, the real container, the real manager: only the connection is the test's own. */
async function boot (container: Container, stone: Record<string, unknown>): Promise<Container> {
  container.instance('blueprint', Config.create({ stone } as any))
  await new QueueServiceProvider(container as any).register()
  return container
}

describe('a queue connection the application builds itself', () => {
  afterEach(() => { QueueManager.setInstance(undefined); JobRegistry.setInstance(undefined) })

  it('is declared with a factory next to the others, and built on first use with its config and the container', async () => {
    const mine: QueueConnection = MemoryQueue.create({ name: 'mine' })
    const factory = vi.fn((_config: unknown, _container: unknown) => mine)
    const container = await boot(Container.create(), {
      queue: { default: 'mine', connections: [{ name: 'mine', defaultQueue: 'emails', factory }] }
    })

    // Lazy: nothing is built until the connection is asked for.
    expect(factory).not.toHaveBeenCalled()

    expect(container.make<QueueConnection>('queue')).toBe(mine)
    expect(factory.mock.calls[0][0]).toMatchObject({ name: 'mine', defaultQueue: 'emails' })
    expect(factory.mock.calls[0][1]).toBe(container)
  })

  it('needs no driver, and wins over one', async () => {
    const mine: QueueConnection = MemoryQueue.create({ name: 'mine' })
    const container = await boot(Container.create(), {
      queue: { connections: [{ name: 'a', factory: () => mine }, { name: 'b', driver: 'redis', factory: () => mine }] }
    })

    const manager = container.make<QueueManager>('queueManager')
    expect(manager.connection('a')).toBe(mine)
    expect(manager.connection('b')).toBe(mine)
  })

  it('reaches the application services through the container it is given', async () => {
    const container = Container.create()
    container.instance('table', 'jobs')
    await boot(container, {
      queue: { default: 'db', connections: [{ name: 'db', factory: (_c: unknown, c: any) => MemoryQueue.create({ name: c.make('table') }) }] }
    })

    expect(container.make<QueueConnection>('queue').name).toBe('jobs')
  })

  it('names the factory in the error when the driver is unknown and there is none', async () => {
    const error = await boot(Container.create(), { queue: { connections: [{ name: 'x', driver: 'sqs' }] } }).catch((e: unknown) => e) as Error

    expect(error).toBeInstanceOf(QueueError)
    expect(error.message).toContain('"sqs"')
    expect(error.message).toContain('factory')
  })

  it('takes a connection with no driver as a memory one', async () => {
    const container = await boot(Container.create(), { queue: { default: 'plain', connections: [{ name: 'plain' }] } })

    expect(container.make<QueueConnection>('queue')).toBeInstanceOf(MemoryQueue)
  })
})

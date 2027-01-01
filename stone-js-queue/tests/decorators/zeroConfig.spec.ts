import { Config } from '@stone-js/config'
import { getBlueprint } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { Queue } from '../../src/decorators/Queue'
import { queueBlueprint } from '../../src/options/QueueBlueprint'
import { QueueServiceProvider } from '../../src/QueueServiceProvider'

describe('@Queue() with no arguments (zero configuration)', () => {
  it('enables the module with the defaults the blueprint has, like registering the blueprint', () => {
    @Queue()
    class Application {}

    const blueprint: any = getBlueprint(Application, { stone: {} })

    expect(blueprint.stone.providers).toEqual([QueueServiceProvider])
    expect(blueprint.stone.queue).toEqual(queueBlueprint.stone.queue)
    expect(blueprint.stone.queue.connections).toBeUndefined()
  })

  it('gives the application a working in-memory queue', async () => {
    @Queue()
    class Application {}

    const container = Container.create()
    container.instance('blueprint', Config.create(getBlueprint(Application, { stone: {} }) as any))
    for (const Provider of (getBlueprint(Application) as any).stone.providers) {
      await new Provider(container).register()
    }

    const queue: any = container.make('queue')
    expect(queue.name).toBe('memory')
    await queue.dispatch('ping', { n: 1 })
    expect(await queue.size('default')).toBe(1)
  })

  it('still takes a connection, and a bucket without a driver is the default connection', () => {
    @Queue({ driver: 'custom', name: 'mine' })
    class WithDriver {}

    @Queue({ maxAttempts: 3 } as any)
    class WithoutDriver {}

    const named: any = getBlueprint(WithDriver, { stone: {} })
    expect(named.stone.queue.default).toBe('mine')
    expect(named.stone.queue.connections).toEqual([expect.objectContaining({ name: 'mine', driver: 'custom' })])

    const bucket: any = getBlueprint(WithoutDriver, { stone: {} })
    expect(bucket.stone.queue.default).toBe('memory')
    expect(bucket.stone.queue.connections).toEqual([{ name: 'memory', driver: 'memory', maxAttempts: 3 }])
  })
})

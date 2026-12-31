import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { CacheManager } from '../../src/CacheManager'
import { CacheError } from '../../src/errors/CacheError'
import type { CacheStore } from '../../src/declarations'
import { MemoryCacheStore } from '../../src/drivers/MemoryCacheStore'
import { CacheServiceProvider } from '../../src/CacheServiceProvider'

/** The real provider, the real container, the real manager: only the store is the test's own. */
async function boot (container: Container, stone: Record<string, unknown>): Promise<Container> {
  container.instance('blueprint', Config.create({ stone } as any))
  await new CacheServiceProvider(container as any).register()
  return container
}

describe('a store the application builds itself', () => {
  afterEach(() => { CacheManager.setInstance(undefined) })

  it('is declared with a factory next to the others, and built on first use with its config and the container', async () => {
    const mine: CacheStore = MemoryCacheStore.create({ name: 'mine' })
    const factory = vi.fn((_config: unknown, _container: unknown) => mine)
    const container = await boot(Container.create(), { cache: { default: 'mine', stores: [{ name: 'mine', ttl: 30, factory }] } })

    // Lazy: nothing is built until the store is asked for.
    expect(factory).not.toHaveBeenCalled()

    expect(container.make<CacheStore>('cache')).toBe(mine)
    expect(factory.mock.calls[0][0]).toMatchObject({ name: 'mine', ttl: 30 })
    expect(factory.mock.calls[0][1]).toBe(container)
  })

  it('needs no driver, and wins over one', async () => {
    const mine: CacheStore = MemoryCacheStore.create({ name: 'mine' })
    const container = await boot(Container.create(), {
      cache: { stores: [{ name: 'a', factory: () => mine }, { name: 'b', driver: 'redis', factory: () => mine }] }
    })

    const manager = container.make<CacheManager>('cacheManager')
    expect(manager.store('a')).toBe(mine)
    expect(manager.store('b')).toBe(mine)
  })

  it('reaches the application services through the container it is given', async () => {
    const container = Container.create()
    container.instance('prefix', 'orders')
    await boot(container, {
      cache: { default: 'db', stores: [{ name: 'db', factory: (_c: unknown, c: any) => MemoryCacheStore.create({ name: c.make('prefix') }) }] }
    })

    expect(container.make<CacheStore>('cache').name).toBe('orders')
  })

  it('names the factory in the error when the driver is unknown and there is none', async () => {
    const error = await boot(Container.create(), { cache: { stores: [{ name: 'x', driver: 'memcached' }] } }).catch((e: unknown) => e) as Error

    expect(error).toBeInstanceOf(CacheError)
    expect(error.message).toContain('"memcached"')
    expect(error.message).toContain('factory')
  })

  it('takes a store with no driver as a memory one', async () => {
    const container = await boot(Container.create(), { cache: { default: 'plain', stores: [{ name: 'plain' }] } })

    expect(container.make<CacheStore>('cache')).toBeInstanceOf(MemoryCacheStore)
  })
})

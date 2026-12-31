import { Config } from '@stone-js/config'
import { getBlueprint } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { Cache } from '../../src/decorators/Cache'
import { cacheBlueprint } from '../../src/options/CacheBlueprint'
import { CacheServiceProvider } from '../../src/CacheServiceProvider'

describe('@Cache() with no arguments (zero configuration)', () => {
  it('enables the module with the defaults the blueprint has, like registering the blueprint', () => {
    @Cache()
    class Application {}

    const blueprint: any = getBlueprint(Application, { stone: {} })

    expect(blueprint.stone.providers).toEqual([CacheServiceProvider])
    expect(blueprint.stone.cache).toEqual(cacheBlueprint.stone.cache)
    expect(blueprint.stone.cache.stores).toBeUndefined()
  })

  it('gives the application a working in-memory cache', async () => {
    @Cache()
    class Application {}

    const container = Container.create()
    container.instance('blueprint', Config.create(getBlueprint(Application, { stone: {} }) as any))
    for (const Provider of (getBlueprint(Application) as any).stone.providers) {
      await new Provider(container).register()
    }

    const cache: any = container.make('cache')
    expect(cache.name).toBe('memory')
    await cache.set('answer', 42)
    expect(await cache.get('answer')).toBe(42)
  })

  it('still takes a store, and a bucket without a driver is an in-memory store', () => {
    @Cache({ driver: 'redis', name: 'sessions', url: 'redis://x' })
    class WithStore {}

    @Cache({ ttl: 60 })
    class WithoutDriver {}

    const store: any = getBlueprint(WithStore, { stone: {} })
    expect(store.stone.cache.default).toBe('sessions')
    expect(store.stone.cache.stores).toEqual([expect.objectContaining({ name: 'sessions', driver: 'redis' })])

    const bucket: any = getBlueprint(WithoutDriver, { stone: {} })
    expect(bucket.stone.cache.default).toBe('memory')
    expect(bucket.stone.cache.stores).toEqual([{ name: 'memory', driver: 'memory', ttl: 60 }])
  })
})

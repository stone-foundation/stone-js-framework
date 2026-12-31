import { FakeRedis } from '../support/FakeRedis'
import { CacheManager } from '../../src/CacheManager'
import { Cacheable } from '../../src/decorators/Cacheable'
import { CacheEvict } from '../../src/decorators/CacheEvict'
import { RedisCacheStore } from '../../src/drivers/RedisCacheStore'

/** A Redis the cache shares with the rest of the company: sessions, a queue, another application. */
function sharedRedis (): FakeRedis {
  const redis = new FakeRedis()
  redis.seed('sess:42', '{"user":42}')
  redis.seed('queue:default:jobs', '[]')
  redis.seed('app2:token', '"t"')
  return redis
}

const foreign = ['app2:token', 'queue:default:jobs', 'sess:42']

describe('a Redis cache store shares its database with other applications', () => {
  it('clear() on a store with no prefix removes only what the store wrote', async () => {
    const redis = sharedRedis()
    const store = RedisCacheStore.create({ name: 'redis', driver: 'redis', client: redis })

    await store.set('a', 1)
    await store.set('b', 2, { tags: ['t'] })
    expect(redis.keys().length).toBeGreaterThan(foreign.length)

    await store.clear()

    expect(redis.keys()).toEqual(foreign)
    expect(await store.get('a')).toBeUndefined()
  })

  it('@CacheEvict({ all: true }) on a store with no prefix removes only the cache', async () => {
    const redis = sharedRedis()
    const manager = CacheManager.create('redis')
    manager.register('redis', RedisCacheStore.create({ name: 'redis', driver: 'redis', client: redis }))
    CacheManager.setInstance(manager)

    try {
      const impl = vi.fn(async (n: number) => n)
      const read = Cacheable()(impl, { name: 'read', kind: 'method' } as any, {}) as (...a: any[]) => Promise<number>
      const flush = CacheEvict({ all: true })(async () => 'done', { name: 'flush', kind: 'method' } as any, {}) as (...a: any[]) => Promise<string>

      await read.call({}, 1)
      await read.call({}, 1)
      expect(impl).toHaveBeenCalledTimes(1)

      await flush.call({})

      expect(redis.keys()).toEqual(foreign)
      await read.call({}, 1)
      expect(impl).toHaveBeenCalledTimes(2)
    } finally {
      CacheManager.setInstance(undefined)
    }
  })

  it('treats an empty prefix as no prefix, never as permission to wipe the database', async () => {
    const redis = sharedRedis()
    const store = RedisCacheStore.create({ name: 'redis', driver: 'redis', prefix: '', client: redis })

    await store.set('a', 1)
    await store.clear()

    expect(redis.keys()).toEqual(foreign)
  })

  it('keeps a configured prefix, and clear() leaves the keys of a neighbour prefix alone', async () => {
    const redis = sharedRedis()
    const mine = RedisCacheStore.create({ name: 'mine', driver: 'redis', prefix: 'app', client: redis })
    const neighbour = RedisCacheStore.create({ name: 'other', driver: 'redis', prefix: 'app2', client: redis })

    await mine.set('a', 1)
    await neighbour.set('a', 2)
    expect(redis.keys()).toContain('app:a')

    await mine.clear()

    expect(await neighbour.get('a')).toBe(2)
    expect(await mine.get('a')).toBeUndefined()
    expect(redis.keys()).toContain('sess:42')
  })

  it('does not let glob characters in the prefix widen what clear() removes', async () => {
    const redis = sharedRedis()
    redis.seed('apple:keep', '1')
    const store = RedisCacheStore.create({ name: 'redis', driver: 'redis', prefix: 'ap*', client: redis })

    await store.set('a', 1)
    await store.clear()

    expect(redis.keys()).toContain('apple:keep')
    expect(redis.keys()).toContain('sess:42')
    expect(await store.get('a')).toBeUndefined()
  })
})

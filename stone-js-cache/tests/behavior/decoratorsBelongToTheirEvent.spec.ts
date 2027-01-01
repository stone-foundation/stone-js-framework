import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { CacheManager } from '../../src/CacheManager'
import { Cacheable } from '../../src/decorators/Cacheable'
import { CachePut } from '../../src/decorators/CachePut'
import { CacheEvict } from '../../src/decorators/CacheEvict'
import { CacheServiceProvider } from '../../src/CacheServiceProvider'

/**
 * The method decorators reach the cache of the event their service was built for.
 *
 * Everything Stone.js builds is built again for every event, and nothing keeps a thing from one event
 * to the next. The decorators used to read "the" cache manager from a static on `CacheManager`, set by
 * whichever event booted last: two events running at once wrote to one another's cache, and a service
 * of an event whose manager had been replaced read the wrong one. A service now asks the container
 * that built it. Real containers, the real provider, real stores.
 */

const ctx = (name: string): any => ({ name, kind: 'method' })

/** A container as the kernel builds it for an event: the real provider, one store of its own. */
function boot (store: string): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { cache: { default: store, stores: [{ name: store, driver: 'memory' }] } } }))
  new CacheServiceProvider(container as any).register()

  return container
}

/** A service with its three methods decorated, built by the container the way a service is. */
function reports (calls: { read: number }): new () => any {
  class Reports {
    async read (id: string): Promise<string> { calls.read++; return `report ${id}` }
    async write (id: string, value: string): Promise<string> { return value }
    async forget (): Promise<void> {}
  }

  Reports.prototype.read = Cacheable({ key: (id: string) => `report:${id}` })(Reports.prototype.read, ctx('read'), {}) as any
  Reports.prototype.write = CachePut({ key: (id: string) => `report:${id}` })(Reports.prototype.write, ctx('write'), {}) as any
  Reports.prototype.forget = CacheEvict({ key: () => 'report:1' })(Reports.prototype.forget, ctx('forget'), {}) as any

  return Reports
}

describe('the method decorators, in the event of their own service', () => {
  it('write to the cache of the event that built the service, whichever event booted last', async () => {
    const calls = { read: 0 }
    const Reports = reports(calls)
    const first = boot('first-event')
    const second = boot('second-event')
    first.autoBinding(Reports)
    second.autoBinding(Reports)

    // `second` booted last. Its manager used to be "the" manager for every service.
    await first.make<any>(Reports).read('1')

    expect(await first.make<any>('cacheManager').store('first-event').get('report:1')).toBe('report 1')
    expect(await second.make<any>('cacheManager').store('second-event').get('report:1')).toBeUndefined()
  })

  it('keep two events that run at the same time apart, for a put and an evict as for a read', async () => {
    const Reports = reports({ read: 0 })
    const first = boot('left')
    const second = boot('right')
    first.autoBinding(Reports)
    second.autoBinding(Reports)
    const left = first.make<any>('cacheManager').store('left')
    const right = second.make<any>('cacheManager').store('right')

    await Promise.all([first.make<any>(Reports).write('1', 'from left'), second.make<any>(Reports).write('1', 'from right')])
    expect(await left.get('report:1')).toBe('from left')
    expect(await right.get('report:1')).toBe('from right')

    await first.make<any>(Reports).forget()
    expect(await left.get('report:1')).toBeUndefined()
    expect(await right.get('report:1')).toBe('from right')
  })

  it('serve a second call of the same event from its cache', async () => {
    const calls = { read: 0 }
    const Reports = reports(calls)
    const event = boot('one-event')
    event.autoBinding(Reports)

    await event.make<any>(Reports).read('1')
    await event.make<any>(Reports).read('1')

    expect(calls.read).toBe(1)
  })

  it('call straight through when the event has no cache module', async () => {
    const calls = { read: 0 }
    const Reports = reports(calls)
    const event = Container.create()
    event.autoBinding(Reports)

    await event.make<any>(Reports).read('1')
    await event.make<any>(Reports).read('1')

    expect(calls.read).toBe(2)
  })

  it('call straight through for a service that no container built', async () => {
    const calls = { read: 0 }
    const Reports = reports(calls)
    boot('somewhere-else')

    const service = new Reports()
    await service.read('1')
    await service.read('1')

    expect(calls.read).toBe(2)
  })

  it('are not served by a process-wide manager: CacheManager has no accessor for one', () => {
    expect(Object.getOwnPropertyNames(CacheManager).sort()).toEqual(['create', 'length', 'name', 'prototype'])
  })
})

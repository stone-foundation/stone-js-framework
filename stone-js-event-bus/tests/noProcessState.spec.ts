import { Config } from '@stone-js/config'
import { EventEmitter } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { EventBusManager } from '../src/EventBusManager'
import { EventBusError } from '../src/errors/EventBusError'
import { EventBusServiceProvider } from '../src/EventBusServiceProvider'

/**
 * The framework keeps no state between two events. The provider used to publish each event's manager
 * in a static field, so under concurrency the manager anyone found there was whichever event booted
 * last. The bus an event uses is the one its own container hands it.
 */

/** What the kernel does for one event: a fresh container, its own configuration, the provider. */
function bootEvent (config: Record<string, unknown>): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { eventBus: config } }))
  container.instance('eventEmitter', EventEmitter.create())
  new EventBusServiceProvider(container as any).register()
  return container
}

describe('the event bus is built for each event and kept by no process', () => {
  it('gives each event its own manager, and a later event does not replace an earlier one', async () => {
    const first = bootEvent({ default: 'a', targets: ['a'], connections: [{ name: 'a', driver: 'memory' }] })
    const second = bootEvent({ default: 'b', targets: ['b'], connections: [{ name: 'b', driver: 'memory' }] })

    const firstBus = first.make<EventBusManager>('eventBus')
    const secondBus = second.make<EventBusManager>('eventBus')

    expect(firstBus).not.toBe(secondBus)
    expect(firstBus.has('a')).toBe(true)
    expect(firstBus.has('b')).toBe(false)
    expect(secondBus.has('b')).toBe(true)

    await firstBus.emit('one', 1)
    await secondBus.emit('two', 2)

    expect((firstBus.connection('a') as any).events).toEqual([{ name: 'one', payload: 1 }])
    expect((secondBus.connection('b') as any).events).toEqual([{ name: 'two', payload: 2 }])
  })

  it('leaves no manager behind for the next event to find', () => {
    bootEvent({})

    expect(() => EventBusManager.getInstance()).toThrow(EventBusError)
  })

  it('says where to look when code still reaches for the process-wide manager', () => {
    expect(() => EventBusManager.getInstance()).toThrow(/Ask the container for it instead/)
    expect(() => EventBusManager.setInstance(EventBusManager.create())).toThrow(/Ask the container for it instead/)
    expect(() => EventBusManager.setInstance(undefined)).toThrow(EventBusError)
  })
})

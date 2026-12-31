import { Config } from '@stone-js/config'
import { EventEmitter } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { JobRegistry } from '../src/JobRegistry'
import { QueueManager } from '../src/QueueManager'
import { QueueServiceProvider } from '../src/QueueServiceProvider'

/**
 * The framework keeps no state between two events. The provider used to publish each event's manager
 * and job registry in static fields that nothing read, so what an event registered stayed in the
 * process for the next one. What an event uses is what its own container hands it.
 */

/** What the kernel does for one event: a fresh container, its own configuration, the provider. */
function bootEvent (config: Record<string, unknown>): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { queue: config } }))
  container.instance('eventEmitter', EventEmitter.create())
  new QueueServiceProvider(container as any).register()
  return container
}

describe('the queue is built for each event and kept by no process', () => {
  it('gives each event its own manager and registry, and a later event does not see an earlier one', () => {
    const first = bootEvent({ default: 'a', connections: [{ name: 'a', driver: 'memory' }], handlers: [{ name: 'only-first', module: () => 1 }] })
    const second = bootEvent({ default: 'b', connections: [{ name: 'b', driver: 'memory' }], handlers: [{ name: 'only-second', module: () => 2 }] })

    const firstManager = first.make<QueueManager>(QueueManager)
    const secondManager = second.make<QueueManager>(QueueManager)
    const firstRegistry = first.make<JobRegistry>(JobRegistry)
    const secondRegistry = second.make<JobRegistry>(JobRegistry)

    expect(firstManager).not.toBe(secondManager)
    expect(firstManager.has('a')).toBe(true)
    expect(firstManager.has('b')).toBe(false)
    expect(secondManager.has('b')).toBe(true)
    expect(firstRegistry).not.toBe(secondRegistry)
    expect(firstRegistry.has('only-first')).toBe(true)
    expect(firstRegistry.has('only-second')).toBe(false)
    expect(secondRegistry.has('only-second')).toBe(true)
  })

  it('has no accessor through which an event could leave its manager or registry behind', () => {
    bootEvent({})

    for (const accessor of ['getInstance', 'setInstance']) {
      expect(accessor in QueueManager).toBe(false)
      expect(accessor in JobRegistry).toBe(false)
    }
  })
})

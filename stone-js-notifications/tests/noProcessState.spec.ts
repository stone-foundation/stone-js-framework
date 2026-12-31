import { Config } from '@stone-js/config'
import { EventEmitter } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { NotificationManager } from '../src/NotificationManager'
import { NotificationServiceProvider } from '../src/NotificationServiceProvider'

/**
 * The framework keeps no state between two events. The provider used to publish each event's channel
 * registry in a static field, and the notifier fell back on it when its container had none, so a
 * notifier could deliver through the channels of whichever event booted last. What an event uses is
 * what its own container hands it.
 */

/** What the kernel does for one event: a fresh container, its own configuration, the provider. */
function bootEvent (config: Record<string, unknown>): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { notifications: config } }))
  container.instance('eventEmitter', EventEmitter.create())
  new NotificationServiceProvider(container as any).register()
  return container
}

describe('the channels are built for each event and kept by no process', () => {
  it('gives each event its own registry, and a later event does not replace an earlier one', () => {
    const first = bootEvent({ channels: [{ name: 'first-only', factory: () => ({ name: 'first-only', send: async () => ({}) }) }] })
    const second = bootEvent({ channels: [{ name: 'second-only', factory: () => ({ name: 'second-only', send: async () => ({}) }) }] })

    const firstChannels = first.make<NotificationManager>(NotificationManager)
    const secondChannels = second.make<NotificationManager>(NotificationManager)

    expect(firstChannels).not.toBe(secondChannels)
    expect(firstChannels.has('first-only')).toBe(true)
    expect(firstChannels.has('second-only')).toBe(false)
    expect(secondChannels.has('second-only')).toBe(true)
    expect(secondChannels.has('first-only')).toBe(false)
  })

  it('has no accessor through which an event could leave its registry behind', () => {
    bootEvent({})

    expect('getInstance' in NotificationManager).toBe(false)
    expect('setInstance' in NotificationManager).toBe(false)
  })
})

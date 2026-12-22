import { Kernel } from '../../src/Kernel'
import { Config } from '@stone-js/config'
import { Logger } from '../../src/logger/Logger'
import { Container } from '@stone-js/service-container'
import { EventEmitter } from '../../src/events/EventEmitter'
import { IncomingEvent } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'

/**
 * A browser application builds ONE container for the whole visit, and each navigation is one more
 * event through the same kernel. The adapter calls `onInit` once, then `onHandlingEvent` once per
 * navigation. `register()` is deduplicated by the kernel; `boot()` is not, so a provider that
 * subscribes or restores a session in `boot()` does it again on every click.
 */
describe('a provider is booted once per container', () => {
  it('runs boot() once however many events the container handles, like register()', async () => {
    const calls = { register: 0, boot: 0 }

    const config = Config.create()
    config.set('stone.providers', [{
      isFactory: true,
      module: () => ({
        register: () => { calls.register++ },
        boot: () => { calls.boot++ }
      })
    }])
    Logger.init(config)

    const kernel = Kernel.create<IncomingEvent, OutgoingResponse>({
      blueprint: config,
      container: Container.create(),
      eventEmitter: EventEmitter.create()
    })

    // What the browser adapter does: `onInit` once, then one `onHandlingEvent` per navigation.
    await kernel.onInit()
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()

    expect(calls.register).toBe(1)
    expect(calls.boot).toBe(1)
  })
})

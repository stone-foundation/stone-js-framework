import { Kernel } from '../../src/Kernel'
import { Config } from '@stone-js/config'
import { Logger } from '../../src/logger/Logger'
import { Container } from '@stone-js/service-container'
import { EventEmitter } from '../../src/events/EventEmitter'
import { CoreServiceProvider } from '../../src/providers/CoreServiceProvider'
import { IncomingEvent } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'

function makeKernel (config: ReturnType<typeof Config.create>): Kernel<IncomingEvent, OutgoingResponse> {
  Logger.init(config)

  return Kernel.create<IncomingEvent, OutgoingResponse>({
    blueprint: config,
    container: Container.create(),
    eventEmitter: EventEmitter.create()
  })
}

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

  it('boots every provider once, whichever form it is written in, and skips one that has no boot()', async () => {
    const booted: string[] = []
    class ClassProvider {
      boot (): void { booted.push('class') }
    }

    const config = Config.create()
    config.set('stone.providers', [
      { isFactory: true, module: () => ({ boot: () => { booted.push('factory') } }) },
      { isClass: true, module: ClassProvider },
      { isFactory: true, module: () => ({ register: () => { booted.push('register-only') } }) }
    ])

    const kernel = makeKernel(config)
    await kernel.onInit()
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()

    expect(booted.sort()).toEqual(['class', 'factory', 'register-only'])
  })

  it('boots a provider again on the next event when its boot() failed, and only until it succeeds', async () => {
    let attempts = 0

    const config = Config.create()
    config.set('stone.providers', [{
      isFactory: true,
      module: () => ({
        boot: () => {
          attempts++
          if (attempts === 1) { throw new Error('the store is not reachable yet') }
        }
      })
    }])

    const kernel = makeKernel(config)
    await kernel.onInit()

    await expect(kernel.onHandlingEvent()).rejects.toThrow('the store is not reachable yet')
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()

    expect(attempts).toBe(2)
  })

  it('boots a provider once when a second event arrives while its boot() is still running, and that event waits for it', async () => {
    const order: string[] = []
    let release: () => void = () => undefined
    let boots = 0

    const config = Config.create()
    config.set('stone.providers', [{
      isFactory: true,
      module: () => ({
        boot: async () => {
          boots++
          order.push('boot started')
          await new Promise<void>((resolve) => { release = resolve })
          order.push('boot finished')
        }
      })
    }])
    config.set('stone.lifecycleHooks.onHandlingEvent', [() => { order.push('event hook') }])

    const kernel = makeKernel(config)
    await kernel.onInit()

    const first = kernel.onHandlingEvent()
    const second = kernel.onHandlingEvent()
    await Promise.resolve()
    release()
    await Promise.all([first, second])

    expect(boots).toBe(1)
    expect(order).toEqual(['boot started', 'boot finished', 'event hook', 'event hook'])
  })

  it('still boots a provider once per event when each event has its own container, as a server does', async () => {
    const calls = { register: 0, boot: 0 }

    const config = Config.create()
    config.set('stone.providers', [{
      isFactory: true,
      module: () => ({
        register: () => { calls.register++ },
        boot: () => { calls.boot++ }
      })
    }])

    for (let event = 0; event < 3; event++) {
      const kernel = makeKernel(config)
      await kernel.onInit()
      await kernel.onHandlingEvent()
    }

    expect(calls).toEqual({ register: 3, boot: 3 })
  })

  it('lets the core provider attach an event listener once, not once per navigation', async () => {
    // The core provider attaches the application's listeners in boot(). Booted on every event, a
    // browser container gave each listener one more subscription per navigation, so the third
    // navigation made every `emit` run it three times.
    const heard: string[] = []

    const config = Config.create()
    config.set('stone.providers', [CoreServiceProvider])
    config.set('stone.listeners', [{
      event: 'cart.updated',
      isFactory: true,
      module: () => (): void => { heard.push('cart.updated') }
    }])

    const eventEmitter = EventEmitter.create()
    Logger.init(config)
    const kernel = Kernel.create<IncomingEvent, OutgoingResponse>({ blueprint: config, container: Container.create(), eventEmitter })

    await kernel.onInit()
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()
    await kernel.onHandlingEvent()
    await eventEmitter.emit('cart.updated')

    expect(heard).toEqual(['cart.updated'])
  })
})

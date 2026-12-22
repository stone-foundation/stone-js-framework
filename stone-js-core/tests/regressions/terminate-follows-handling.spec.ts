import { Kernel } from '../../src/Kernel'
import { Config } from '@stone-js/config'
import { Logger } from '../../src/logger/Logger'
import { Adapter } from '../../src/adapter/Adapter'
import { Container } from '@stone-js/service-container'
import { EventEmitter } from '../../src/events/EventEmitter'
import { AdapterEventBuilder } from '../../src/adapter/AdapterEventBuilder'
import { IncomingEvent, IncomingEventOptions } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'
import { AdapterContext, IBlueprint, IRawResponseWrapper, RawResponseOptions } from '../../src/declarations'

/**
 * A view that fails to render, once the handler has answered. `onHandlingEvent` is how an
 * application learns that an event started (a progress bar opens a counter on it) and `onTerminate`
 * is how it learns the event is over (the bar closes it). The pair has to hold when the render
 * throws, or the counter never comes back down.
 */
class Adapter4Test extends Adapter<Record<string, unknown>, string, any, IncomingEvent, IncomingEventOptions, OutgoingResponse> {
  static create (blueprint: IBlueprint): Adapter4Test { return new this(blueprint) }
  async run<T = unknown>(): Promise<T> { throw new Error('not used') }

  async send (context: AdapterContext<any, any, any, any, any, any>, kernel: Kernel<IncomingEvent, OutgoingResponse>): Promise<string> {
    return await this.sendEventThroughDestination(context, kernel)
  }
}

describe('onTerminate follows every onHandlingEvent', () => {
  it('runs onTerminate for an event whose response fails to render', async () => {
    const hooks = { onHandlingEvent: 0, onTerminate: 0 }

    const blueprint = Config.create()
    blueprint.set('stone.adapter.middleware', [])
    blueprint.set('stone.kernel.eventHandler', { module: () => OutgoingResponse.create({ content: { ok: true } }) })
    blueprint.set('stone.lifecycleHooks.onHandlingEvent', [() => { hooks.onHandlingEvent++ }])
    blueprint.set('stone.lifecycleHooks.onTerminate', [() => { hooks.onTerminate++ }])
    Logger.init(blueprint)

    const kernel = Kernel.create<IncomingEvent, OutgoingResponse>({
      blueprint,
      container: Container.create(),
      eventEmitter: EventEmitter.create()
    })
    await kernel.onInit()

    const context: AdapterContext<any, any, any, any, any, any> = {
      rawEvent: {},
      executionContext: {},
      incomingEventBuilder: AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
        resolver: (options) => IncomingEvent.create(options)
      }).add('source', { platform: 'test', rawEvent: {}, rawContext: {} }),
      rawResponseBuilder: AdapterEventBuilder.create<RawResponseOptions, IRawResponseWrapper<string>>({
        resolver: () => ({ respond: () => { throw new Error('render failed') } })
      })
    }

    await Adapter4Test.create(blueprint).send(context, kernel).catch(() => undefined)

    expect(hooks.onHandlingEvent).toBe(1)
    expect(hooks.onTerminate).toBe(hooks.onHandlingEvent)
  })
})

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
 * `onHandlingEvent` is how an application learns that an event started (a progress bar opens a
 * counter on it) and `onTerminate` is how it learns the event is over (the bar closes it). The pair
 * has to hold whatever goes wrong once the handler has been entered, or the counter never comes back
 * down.
 */
class Adapter4Test extends Adapter<Record<string, unknown>, string, any, IncomingEvent, IncomingEventOptions, OutgoingResponse> {
  static create (blueprint: IBlueprint): Adapter4Test { return new this(blueprint) }
  async run<T = unknown>(): Promise<T> { throw new Error('not used') }

  async send (context: AdapterContext<any, any, any, any, any, any>, kernel: Kernel<IncomingEvent, OutgoingResponse>): Promise<string> {
    return await this.sendEventThroughDestination(context, kernel)
  }
}

/**
 * The shape of the FaaS adapters: when the destination fails they answer through the error handler
 * and build a second response with the same handler, so that `onTerminate` runs on the error path.
 */
class FaasShapedAdapter4Test extends Adapter4Test {
  static create (blueprint: IBlueprint): FaasShapedAdapter4Test { return new this(blueprint) }

  async send (context: AdapterContext<any, any, any, any, any, any>, kernel: Kernel<IncomingEvent, OutgoingResponse>): Promise<string> {
    try {
      return await this.sendEventThroughDestination(context, kernel)
    } catch (error: any) {
      const rawResponseBuilder = await this.handleError(error, context)
      return await this.buildRawResponse({ ...context, rawResponseBuilder }, kernel)
    }
  }
}

interface Scenario {
  render?: () => string
  handler?: () => OutgoingResponse
  adapter?: typeof Adapter4Test
  onBuildingRawResponse?: () => void
}

async function runOneEvent ({ render, handler, adapter = Adapter4Test, onBuildingRawResponse }: Scenario): Promise<{ hooks: { onHandlingEvent: number, onTerminate: number }, outcome: string }> {
  const hooks = { onHandlingEvent: 0, onTerminate: 0 }

  const blueprint = Config.create()
  blueprint.set('stone.adapter.middleware', [])
  blueprint.set('stone.kernel.eventHandler', { module: handler ?? (() => OutgoingResponse.create({ content: { ok: true } })) })
  blueprint.set('stone.lifecycleHooks.onHandlingEvent', [() => { hooks.onHandlingEvent++ }])
  blueprint.set('stone.lifecycleHooks.onTerminate', [() => { hooks.onTerminate++ }])
  blueprint.set('stone.adapter.errorHandlers.default', {
    module: () => (_error: Error, context: AdapterContext<any, any, any, any, any, any>) => context.rawResponseBuilder.add('answer', 'error page'),
    isFactory: true
  })
  if (onBuildingRawResponse !== undefined) {
    blueprint.set('stone.lifecycleHooks.onBuildingRawResponse', [onBuildingRawResponse])
  }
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
    // `as any`: the builder is typed by its option keys, the context by `any`, at this boundary only
    incomingEventBuilder: AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    }).add('source', { platform: 'test', rawEvent: {}, rawContext: {} }) as any,
    rawResponseBuilder: AdapterEventBuilder.create<RawResponseOptions, IRawResponseWrapper<string>>({
      resolver: (options) => ({ respond: render ?? (() => String(options.answer ?? 'ok')) })
    })
  }

  const outcome = await adapter.create(blueprint).send(context, kernel).then(
    (response) => `answered ${response}`,
    (error: Error) => `rejected ${error.message}`
  )

  return { hooks, outcome }
}

describe('onTerminate follows every onHandlingEvent', () => {
  it('runs onTerminate for an event whose response fails to render', async () => {
    const { hooks, outcome } = await runOneEvent({ render: () => { throw new Error('render failed') } })

    expect(outcome).toBe('rejected render failed')
    expect(hooks.onHandlingEvent).toBe(1)
    expect(hooks.onTerminate).toBe(hooks.onHandlingEvent)
  })

  it('runs onTerminate for an event whose raw response could not even be started', async () => {
    const { hooks, outcome } = await runOneEvent({ onBuildingRawResponse: () => { throw new Error('hook failed') } })

    expect(outcome).toBe('rejected hook failed')
    expect(hooks.onHandlingEvent).toBe(1)
    expect(hooks.onTerminate).toBe(1)
  })

  it('still runs onTerminate once for an event answered normally', async () => {
    const { hooks, outcome } = await runOneEvent({})

    expect(outcome).toBe('answered ok')
    expect(hooks).toEqual({ onHandlingEvent: 1, onTerminate: 1 })
  })

  it('still runs onTerminate once for an event whose handler throws and is answered by the error handler', async () => {
    const { hooks, outcome } = await runOneEvent({ handler: () => { throw new Error('handler failed') } })

    expect(outcome).toBe('answered error page')
    expect(hooks).toEqual({ onHandlingEvent: 1, onTerminate: 1 })
  })

  it('runs onTerminate once, not twice, when the adapter answers a failed render with a second response', async () => {
    let renders = 0
    const render = (): string => {
      renders++
      if (renders === 1) { throw new Error('render failed') }
      return 'second response'
    }

    const { hooks, outcome } = await runOneEvent({ render, adapter: FaasShapedAdapter4Test })

    expect(renders).toBe(2)
    expect(outcome).toBe('answered second response')
    expect(hooks).toEqual({ onHandlingEvent: 1, onTerminate: 1 })
  })
})

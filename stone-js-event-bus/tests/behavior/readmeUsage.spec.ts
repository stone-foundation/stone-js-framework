import { EventEmitter } from '@stone-js/core'
import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { EventBusManager } from '../../src/EventBusManager'
import { type MemoryEventBus } from '../../src/drivers/MemoryEventBus'
import { EventBusServiceProvider } from '../../src/EventBusServiceProvider'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/event-bus': async () => await import('../../src/decorators/EventBus')
}

/**
 * The "Emit" snippet that uses the injected bus, run as written: it is read from the README itself,
 * compiled the way the build compiles it, and resolved by the real container, which hands a class that
 * asks for `eventBus` the manager the real provider bound. The cloud target is a `memory` connection named
 * `eventbridge`, the name `@EventBus({ driver: 'eventbridge' })` gives its connection: it records what it is
 * given instead of reaching EventBridge, the one thing that cannot run here.
 */
describe('README: Emit', () => {
  afterEach(() => { EventBusManager.setInstance(undefined) })

  it('a service that asks for `eventBus` reaches the in-process listeners and the cloud bus with one call', async () => {
    const [, snippet] = codeBlocks('Emit')
    const { OrderService } = await runSnippet(snippet, modules)

    const emitter = EventEmitter.create()
    const heard: unknown[] = []
    emitter.on('order.shipped', (payload: unknown) => { heard.push(payload) })

    const container = Container.create()
    container.instance('eventEmitter', emitter)
    container.instance('blueprint', Config.create({ stone: { eventBus: { connections: [{ name: 'eventbridge', driver: 'memory' }] } } }))
    new EventBusServiceProvider(container as any).register()

    await container.resolve<any>(OrderService).ship({ id: 'o1' })

    expect(heard).toEqual([{ id: 'o1' }])
    expect((container.make<EventBusManager>('eventBus').connection('eventbridge') as MemoryEventBus).events).toEqual([{ name: 'order.shipped', payload: { id: 'o1' } }])
  })
})

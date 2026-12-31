import { IncomingEvent } from '@stone-js/core'
import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { MemoryBroadcaster } from '../../src/drivers/MemoryBroadcaster'
import { RealtimeManager } from '../../src/RealtimeManager'
import { RealtimeServiceProvider } from '../../src/RealtimeServiceProvider'
import { type RealtimeMessage } from '../../src/declarations'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/realtime': async () => ({
    ...await import('../../src/decorators/RealtimeGateway'),
    ...await import('../../src/decorators/handlers'),
    ...await import('../../src/utils')
  })
}

/** A real container with the realtime provider registered by the real provider, as the kernel builds it for an event. */
function boot (): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { realtime: {} } }))
  new RealtimeServiceProvider(container as any).register()

  return container
}

/** An event as a gateway receives it, built by the real constructor. */
const eventOf = (key: string): IncomingEvent =>
  IncomingEvent.create({ metadata: { 'detail-type': key }, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })

/**
 * The README snippets that use the injected broadcaster, run as written: they are read from the README
 * itself, compiled the way the build compiles them, and resolved by the real container, which hands a
 * class that asks for `realtime` the broadcaster the real provider bound. The README and the test cannot
 * drift apart, because the test has no copy of the snippets.
 */
describe('README: the injected broadcaster', () => {
  const received: Array<RealtimeMessage<unknown>> = []
  let stop: () => void

  beforeEach(() => {
    received.length = 0
    stop = MemoryBroadcaster.create({ name: 'memory' }).on('*', (message) => { received.push(message) })
  })

  afterEach(() => {
    stop()
    RealtimeManager.setInstance(undefined)
  })

  it('Broadcast: a service that asks for `realtime` emits on the channel', async () => {
    const [snippet] = codeBlocks('Broadcast')
    const { OrderService } = await runSnippet(snippet, modules)

    await boot().resolve<any>(OrderService).ship({ id: 7 })

    expect(received).toEqual([{ channel: 'order:7', event: 'shipped', payload: { at: expect.any(Number) } }])
  })

  it('Listen with a gateway: a gateway that asks for `realtime` answers a message on the channel', async () => {
    const [snippet] = codeBlocks('Listen with a gateway')
    const { Chat } = await runSnippet(snippet, modules)
    const chat = boot().resolve<any>(Chat)

    await chat.onConnect({}, eventOf('connect'))
    await chat.onMessage({ text: 'hi' }, eventOf('event:room:1:message'))

    expect(received).toEqual([{ channel: 'room:1', event: 'message', payload: { text: 'hi' } }])
  })
})

import { IncomingEvent } from '@stone-js/core'
import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { MemoryBroadcaster, RealtimeManager, RealtimeServiceProvider, type RealtimeMessage } from '@stone-js/realtime'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: the other packages are read from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/realtime': async () => await import('@stone-js/realtime')
}

/** An event as a gateway receives it, built by the real constructor. */
const eventOf = (key: string): IncomingEvent =>
  IncomingEvent.create({ metadata: { 'detail-type': key }, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })

/**
 * The gateway of the "Enable it" section, run as written: it is read from the README itself, compiled the
 * way the build compiles it, and resolved by the real container, which hands a gateway that asks for
 * `realtime` the broadcaster the real realtime provider bound. A listener on the same broadcaster stands
 * for the sockets.
 */
describe('README: Enable it', () => {
  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('shows the application and the gateway', () => {
    expect(codeBlocks('Enable it')).toHaveLength(2)
  })

  it('a gateway that asks for `realtime` answers a message on the channel', async () => {
    const [, snippet] = codeBlocks('Enable it')
    const { Chat } = await runSnippet(snippet, modules)

    const received: Array<RealtimeMessage<unknown>> = []
    const stop = MemoryBroadcaster.create({ name: 'memory' }).on('room:1', (message) => { received.push(message) })

    const container = Container.create()
    container.instance('blueprint', Config.create({ stone: { realtime: {} } }))
    new RealtimeServiceProvider(container as any).register()
    const chat = container.resolve<any>(Chat)

    await chat.onConnect({}, eventOf('connect'))
    await chat.onMessage({ text: 'hi' }, eventOf('event:room:1:message'))
    stop()

    expect(received).toEqual([{ channel: 'room:1', event: 'message', payload: { text: 'hi' } }])
  })
})

import { StoneApp } from '@stone-js/core'
import { KeyHandler, KeyRouting, OnKey } from '@stone-js/router'
import { createTestApp } from '../src/createTestApp'
import { makeIncomingEvent } from '../src/factories'

/**
 * A keyed application, reached the way an adapter reaches it.
 *
 * The cloud and the socket adapters build their event with the raw event of the platform as its
 * metadata, so the routing key (`detail-type` on a bus event) sits in `event.metadata`. The default
 * extractor used to ask `event.get('metadata')`, which looks for a field called `metadata` INSIDE the
 * metadata and found none: no real event ever reached a `@OnKey` handler, while the unit tests, whose
 * stand-in event answered that question, passed.
 */
const received: unknown[] = []

@KeyHandler()
class Chat {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey('event:room:1:message')
  onMessage (payload: unknown): string {
    received.push(payload)
    return 'delivered'
  }
}

@KeyRouting({ strict: true })
@StoneApp({ name: 'KeyedApp' })
class Application {}

describe('key routing through the kernel', () => {
  beforeEach(() => { received.length = 0 })

  it('routes an event whose metadata is the raw event of the platform to its handler', async () => {
    const app = await createTestApp({ envFile: false, modules: [Application, Chat] as any[] })

    const response: any = await app.send(makeIncomingEvent({ 'detail-type': 'event:room:1:message', detail: { text: 'hi' } }))

    expect(received).toEqual([{ text: 'hi' }])
    expect(response.content).toBe('delivered')
  })

  it('refuses an event with no routing key instead of dropping it in silence', async () => {
    const app = await createTestApp({ envFile: false, modules: [Application, Chat] as any[] })

    await expect(app.send(makeIncomingEvent({ detail: { text: 'hi' } }))).rejects.toThrow(/KeyRoutingError/)
    expect(received).toEqual([])
  })
})

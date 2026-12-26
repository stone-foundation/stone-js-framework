import { IncomingEvent } from '@stone-js/core'
import { KeyRouter } from '../src/KeyRouter'
import { KeyRoutingEventHandler } from '../src/KeyRoutingEventHandler'

describe('routing an event the way an adapter really builds it', () => {
  it('reaches the handler of the `detail-type` carried by the raw event the adapter kept as metadata', async () => {
    // Every adapter keeps the raw platform event as the incoming event's metadata, so the routing key
    // lives at `event.metadata['detail-type']`: `.add('metadata', context.rawEvent)` in
    // `aws-lambda-adapter`, `aws-apigw-ws-adapter` and `node-ws-adapter`. The tests next door build an
    // event whose `get('metadata')` answers the raw event, which no real event does: `get(key)` reads
    // a path *inside* the metadata, so `get('metadata')` is `metadata.metadata`, and the default
    // extractor found no key. Replayed end to end through the real Lambda adapter: the handler was
    // called 0 times and Lambda answered `{}`.
    const rawEvent = { 'detail-type': 'connect', detail: { connectionId: 'abc' } }
    const event = IncomingEvent.create({
      metadata: rawEvent,
      source: { rawEvent, rawContext: {}, platform: 'test' } as any
    })

    const received: unknown[] = []
    const keyRouter = KeyRouter.create().register('connect', (payload: unknown) => { received.push(payload) })
    const handler = KeyRoutingEventHandler.create({ keyRouter, blueprint: { get: (_key: string, fallback: unknown) => fallback } as any })

    await handler.handle(event)

    expect(received, 'a raw event carrying a `detail-type` must reach its handler, with its `detail` as payload').toEqual([{ connectionId: 'abc' }])
  })
})

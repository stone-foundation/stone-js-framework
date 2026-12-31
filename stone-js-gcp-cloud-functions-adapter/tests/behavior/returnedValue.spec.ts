import { invoke } from './support'
import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { defineStoneApp, type IncomingEvent } from '@stone-js/core'

/** The CloudEvent a Pub/Sub trigger delivers to a 2nd-gen function. */
const rawEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' }, subscription: 'projects/my-project/subscriptions/orders-sub' } }

describe('what a GCP Cloud Functions handler returns', () => {
  it('is not forwarded: an event trigger has no use for it, and the response stays empty', async () => {
    const app = defineStoneApp(
      async (_event: IncomingEvent) => ({ status: 'processed', items: [{ sku: 'a' }] }),
      { name: 'worker' },
      [gcpCloudFunctionsAdapterBlueprint]
    )

    expect(await invoke(rawEvent, undefined, app)).toEqual({ settled: 'resolved', response: {} })
  })
})

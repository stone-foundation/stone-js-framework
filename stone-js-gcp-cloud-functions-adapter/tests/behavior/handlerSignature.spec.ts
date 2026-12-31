import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { stoneApp, defineStoneApp, type IncomingEvent } from '@stone-js/core'

/** The CloudEvent a Pub/Sub trigger delivers to a 2nd-gen function. */
const cloudEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' } } }

/** What a 1st-gen background function receives as its second argument. */
const backgroundContext = { eventId: '1144231683168617', timestamp: '2026-12-21T10:00:00.000Z', eventType: 'google.pubsub.topic.publish', resource: { service: 'pubsub.googleapis.com', name: 'projects/my-project/topics/orders' } }

type PlatformHandler = (...args: unknown[]) => Promise<unknown>

/**
 * The handler `run()` returns is what the user registers with the Functions Framework
 * (`functions.cloudEvent('stone', handler)`). The framework reads `handler.length` to choose how it
 * waits for the function: a CloudEvent function that declares more than one parameter is a
 * callback-style function, the framework passes it a callback as the second argument and sends no
 * HTTP response until that callback is called. Stone never calls it, so the platform saw an
 * invocation that never ended: it retried, or timed out, on every event.
 */
describe('the handler run() returns, as the Functions Framework reads it', () => {
  /** Builds the real app and hands back what `run()` returns, with the events the app handled. */
  async function build (): Promise<{ handler: PlatformHandler, events: IncomingEvent[] }> {
    const events: IncomingEvent[] = []
    const App = defineStoneApp(async (event: IncomingEvent) => { events.push(event) }, { name: 'worker' }, [gcpCloudFunctionsAdapterBlueprint])

    return { handler: await stoneApp({ modules: [App] }).run<PlatformHandler>(), events }
  }

  it('declares at most one parameter, so that it is not taken for a callback-style CloudEvent function', async () => {
    const { handler } = await build()

    expect(handler.length).toBeLessThanOrEqual(1)
  })

  it('answers when it is called with the CloudEvent alone, as a CloudEvent function is', async () => {
    const { handler, events } = await build()

    await expect(handler(cloudEvent)).resolves.toEqual({})

    expect(events).toHaveLength(1)
    expect(events[0].get<string>('type')).toBe('google.cloud.pubsub.topic.v1.messagePublished')
    expect(events[0].source.rawContext).toEqual({})
  })

  it('answers when it is called with the data and the context, as a 1st-gen background function is, and hands the handler that context', async () => {
    const { handler, events } = await build()

    await expect(handler(cloudEvent.data, backgroundContext)).resolves.toEqual({})

    expect(events).toHaveLength(1)
    expect(events[0].get<string>('message.messageId')).toBe('1234567890')
    expect(events[0].source.rawContext).toBe(backgroundContext)
  })
})

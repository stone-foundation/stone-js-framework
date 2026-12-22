import { invoke } from './support'
import { GcpCloudFunctions } from '../../src/decorators/GcpCloudFunctions'
import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, stoneApp, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** A Pub/Sub message, as the Functions Framework hands it to a CloudEvent function (a plain object). */
const rawEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' } } }
const executionContext = undefined

/**
 * The snippets of the README "Usage" section, run for real, and the statement of its Introduction
 * about what the event carries. Each snippet is copied from the README as written: one that stops
 * working must fail here before it misleads someone. The platform's own SDK
 * (`@google-cloud/functions-framework`) is the one thing not run: a stand-in records what the snippet
 * registers, and the registered handler is then invoked. The handlers of these snippets return nothing
 * (the platform does not use the value of an event function), so what they received is read from a
 * spy that calls through to the real handler.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @GcpCloudFunctions()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<void> {
        if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
          // Handle the Pub/Sub message
        }
      }
    }

    const handle = vi.spyOn(Application.prototype, 'handle')

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({ settled: 'resolved' })
    expect(handle).toHaveBeenCalledTimes(1)
    expect(handle.mock.calls[0][0].get('type')).toBe('google.cloud.pubsub.topic.v1.messagePublished')
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const handler = vi.fn(async (event: IncomingEvent): Promise<void> => {
      if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
        // Handle the Pub/Sub message
      }
    })

    const App = defineStoneApp(handler, { name: 'workers' }, [gcpCloudFunctionsAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toMatchObject({ settled: 'resolved' })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0].get('type')).toBe('google.cloud.pubsub.topic.v1.messagePublished')
  })

  it('run() returns the CloudEvent handler that the snippet registers with the Functions Framework', async () => {
    @GcpCloudFunctions()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<void> {
        if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
          // Handle the Pub/Sub message
        }
      }
    }

    const handle = vi.spyOn(Application.prototype, 'handle')
    const registered: Array<{ name: string, handler: any }> = []
    const functions = { cloudEvent: (name: string, handler: any) => { registered.push({ name, handler }) } }

    functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())

    expect(registered).toHaveLength(1)
    await registered[0].handler(rawEvent)
    expect(handle).toHaveBeenCalledTimes(1)
  })

  it('the handler the snippet registers is a promise-style CloudEvent function, which the Functions Framework answers for', async () => {
    @GcpCloudFunctions()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<void> {
        if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
          // Handle the Pub/Sub message
        }
      }
    }

    const registered: Array<{ name: string, handler: any }> = []
    const functions = { cloudEvent: (name: string, handler: any) => { registered.push({ name, handler }) } }

    functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())

    // The Functions Framework takes a CloudEvent function that declares more than one parameter for a
    // callback-style one, and then waits for a callback that Stone never calls (no HTTP response is sent).
    expect(registered[0].handler.length).toBeLessThanOrEqual(1)
  })
})

describe('README: Introduction, what the event carries', () => {
  it('the whole CloudEvent is the event metadata, so one handler can dispatch on its type', async () => {
    const events: IncomingEvent[] = []
    const App = defineStoneApp(async (event: IncomingEvent) => { events.push(event) }, {}, [gcpCloudFunctionsAdapterBlueprint])

    await invoke(rawEvent, executionContext, App)

    expect(events).toHaveLength(1)
    expect(events[0].metadata).toEqual(rawEvent)
    expect(events[0].get<string>('type')).toBe('google.cloud.pubsub.topic.v1.messagePublished')
    expect(events[0].get<string>('source')).toBe('//pubsub.googleapis.com/projects/my-project/topics/orders')
    expect(events[0].get<string>('id')).toBe('1234567890')
  })
})

import { invoke } from './support'
import { AzureFunctions } from '../../src/decorators/AzureFunctions'
import { azureFunctionsAdapterBlueprint } from '../../src/options/AzureFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, stoneApp, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** A Queue Storage message, as the Azure Functions runtime hands it to a queue trigger (the JSON body, parsed). */
const rawEvent = { order: 'A-1' }
const executionContext = { invocationId: '5f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', functionName: 'queue-consumer', triggerMetadata: { dequeueCount: 1, id: 'f1c5c1a2-0b2d-4d57-a3a4-5f0a2d9c1e77' } }

/**
 * The snippets of the README "Usage" section, run for real, and the statements of its Introduction
 * about what the event carries. Each snippet is copied from the README as written: one that stops
 * working must fail here before it misleads someone. The platform's own SDK (`@azure/functions`) is
 * the one thing not run: a stand-in records what the snippet registers, and the registered handler
 * is then invoked.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @AzureFunctions()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { order: event.get<string>('order') }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { order: 'A-1' } })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const handler = async (event: IncomingEvent): Promise<Record<string, unknown>> => {
      return { order: event.get<string>('order') }
    }

    const App = defineStoneApp(handler, { name: 'workers' }, [azureFunctionsAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toEqual({ settled: 'resolved', response: { order: 'A-1' } })
  })

  it('run() returns the trigger handler that the snippet registers with @azure/functions', async () => {
    @AzureFunctions()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { order: event.get<string>('order') }
      }
    }

    const registered: Array<{ name: string, options: any }> = []
    const app = { storageQueue: (name: string, options: any) => { registered.push({ name, options }) } }

    app.storageQueue('stone', {
      queueName: 'jobs',
      connection: 'AzureWebJobsStorage',
      handler: await stoneApp({ modules: [Application] }).run()
    })

    expect(registered).toHaveLength(1)
    expect(await registered[0].options.handler(rawEvent, executionContext)).toEqual({ order: 'A-1' })
  })
})

describe('README: Introduction, what the event carries', () => {
  /** Runs one invocation and hands back the event the handler received. */
  async function receive (input: unknown): Promise<IncomingEvent> {
    const events: IncomingEvent[] = []
    const App = defineStoneApp(async (event: IncomingEvent) => { events.push(event) }, {}, [azureFunctionsAdapterBlueprint])

    await invoke(input, executionContext, App)

    return events[0]
  }

  it('an object input (a JSON queue message) has its properties as the event metadata', async () => {
    const event = await receive({ order: 'A-1', lines: [{ sku: 'x', qty: 2 }] })

    expect(event.metadata).toEqual({ order: 'A-1', lines: [{ sku: 'x', qty: 2 }] })
    expect(event.get<string>('order')).toBe('A-1')
  })

  it('a text message leaves the metadata empty, and is on event.source.rawEvent', async () => {
    const event = await receive('order A-1')

    expect(event.metadata).toEqual({})
    expect(event.source.rawEvent).toBe('order A-1')
  })

  it('a blob delivered as a Buffer leaves the metadata empty, and is on event.source.rawEvent', async () => {
    const blob = Buffer.from([0x89, 0x50, 0x4e, 0x47])

    const event = await receive(blob)

    expect(event.metadata).toEqual({})
    expect(event.source.rawEvent).toBe(blob)
  })

  it('the invocation context, triggerMetadata included, is on event.source.rawContext', async () => {
    const event = await receive(rawEvent)

    expect(event.source.rawContext).toBe(executionContext)
    expect((event.source.rawContext as typeof executionContext).triggerMetadata.dequeueCount).toBe(1)
  })
})

import { AZURE_FUNCTIONS_PLATFORM } from '../../src/constants'
import { AzureFunctions } from '../../src/decorators/AzureFunctions'
import { invoke, recordingLogger } from './support'
import { azureFunctionsAdapterBlueprint } from '../../src/options/AzureFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, defineConfig, type IBlueprint, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** A Queue Storage message, as the Azure Functions runtime hands it to a queue trigger (the JSON body, parsed). */
const rawEvent = { order: 'A-1' }
const executionContext = { invocationId: '5f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', functionName: 'queue-consumer', triggerMetadata: { dequeueCount: 1, id: 'f1c5c1a2-0b2d-4d57-a3a4-5f0a2d9c1e77' } }

/**
 * The snippets of the README, run for real. Each one is copied from the README as written:
 * a snippet that stops working must fail here before it misleads someone.
 */
describe('README: What your handler returns', () => {
  it('the returned object is the response', async () => {
    @StoneApp()
    @AzureFunctions()
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { order: event.get<string>('order'), status: 'processed' }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({
      settled: 'resolved',
      response: { order: 'A-1', status: 'processed' }
    })
  })
})

describe('README: Failures and retries', () => {
  it('Declarative API: rethrowOnError: false in the decorator options keeps the invocation from failing', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AzureFunctions({ rethrowOnError: false })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('Declarative API: by default the invocation fails with the original error', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AzureFunctions()
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({
      settled: 'rejected',
      error: { message: 'the order could not be saved' }
    })
  })

  it('Imperative API: stone.adapter.rethrowOnError set on the current adapter keeps the invocation from failing', async () => {
    const handler = async (event: IncomingEvent): Promise<Record<string, unknown>> => {
      throw new Error('the order could not be saved')
    }

    const App = defineStoneApp(handler, { logger: { resolver: recordingLogger() } }, [azureFunctionsAdapterBlueprint])

    const AppConfig = defineConfig({
      afterConfigure (blueprint: IBlueprint) {
        if (blueprint.is('stone.adapter.platform', AZURE_FUNCTIONS_PLATFORM)) {
          blueprint.set('stone.adapter.rethrowOnError', false)
        }
      }
    })

    expect(await invoke(rawEvent, executionContext, App, AppConfig)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })
})

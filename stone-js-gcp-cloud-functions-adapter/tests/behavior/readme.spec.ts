import { GCP_CLOUD_FUNCTIONS_PLATFORM } from '../../src/constants'
import { GcpCloudFunctions } from '../../src/decorators/GcpCloudFunctions'
import { invoke, recordingLogger } from './support'
import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, defineConfig, type IBlueprint, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** The CloudEvent a Pub/Sub trigger delivers to a 2nd-gen function. */
const rawEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' }, subscription: 'projects/my-project/subscriptions/orders-sub' } }
const executionContext = undefined

/**
 * The snippets of the README, run for real. Each one is copied from the README as written:
 * a snippet that stops working must fail here before it misleads someone.
 */
describe('README: Failures and retries', () => {
  it('Declarative API: rethrowOnError: false in the decorator options keeps the invocation from failing', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @GcpCloudFunctions({ rethrowOnError: false })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('Declarative API: by default the invocation fails with the original error', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @GcpCloudFunctions()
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

    const App = defineStoneApp(handler, { logger: { resolver: recordingLogger() } }, [gcpCloudFunctionsAdapterBlueprint])

    const AppConfig = defineConfig({
      afterConfigure (blueprint: IBlueprint) {
        if (blueprint.is('stone.adapter.platform', GCP_CLOUD_FUNCTIONS_PLATFORM)) {
          blueprint.set('stone.adapter.rethrowOnError', false)
        }
      }
    })

    expect(await invoke(rawEvent, executionContext, App, AppConfig)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })
})

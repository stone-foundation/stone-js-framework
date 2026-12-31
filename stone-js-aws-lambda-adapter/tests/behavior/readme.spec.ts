import { AwsLambda } from '../../src/decorators/AwsLambda'
import { AWS_LAMBDA_PLATFORM } from '../../src/constants'
import { invoke, recordingLogger } from './support'
import { awsLambdaAdapterBlueprint } from '../../src/options/AwsLambdaAdapterBlueprint'
import { StoneApp, defineStoneApp, defineConfig, type IBlueprint, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/**
 * The snippets of the README, run for real. Each one is copied from the README as written:
 * a snippet that stops working must fail here before it misleads someone.
 */
describe('README: Usage', () => {
  it('Declarative API: the returned object is the Lambda response', async () => {
    @StoneApp()
    @AwsLambda()
    class LambdaHandler implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        const payload = event.get<any>('payload')
        // Process message or do background work
        return { success: true, received: payload }
      }
    }

    expect(await invoke({ payload: 'hello' }, LambdaHandler)).toEqual({
      settled: 'resolved',
      response: { success: true, received: 'hello' }
    })
  })

  it('Imperative API: a handler that returns nothing answers with an empty response', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    const handler = async (event: IncomingEvent): Promise<void> => {
      const task = event.get<string>('task')
      console.log(`Processing task: ${String(task)}`)
    }

    const App = defineStoneApp(handler, {}, [awsLambdaAdapterBlueprint])

    expect(await invoke({ task: 'cleanup' }, App)).toEqual({ settled: 'resolved', response: {} })
    expect(log).toHaveBeenCalledWith('Processing task: cleanup')
    log.mockRestore()
  })
})

describe('README: What your handler returns', () => {
  it('a queue consumer reports the records it could not process with batchItemFailures', async () => {
    @StoneApp()
    @AwsLambda()
    class QueueConsumer implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
        const failed = records.filter((record) => record.body === 'poison')

        return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
      }
    }

    const records = [
      { messageId: 'm-1', body: 'fine' },
      { messageId: 'm-2', body: 'poison' },
      { messageId: 'm-3', body: 'fine' }
    ]

    expect(await invoke({ Records: records }, QueueConsumer)).toEqual({
      settled: 'resolved',
      response: { batchItemFailures: [{ itemIdentifier: 'm-2' }] }
    })
  })
})

describe('README: Failures and retries', () => {
  it('Declarative API: rethrowOnError: false in the decorator options keeps the invocation from failing', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AwsLambda({ rethrowOnError: false })
    class LambdaHandler implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke({ Records: [] }, LambdaHandler)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('Declarative API: the default fails the invocation', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AwsLambda()
    class LambdaHandler implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke({ Records: [] }, LambdaHandler)).toMatchObject({
      settled: 'rejected',
      error: { message: 'the order could not be saved' }
    })
  })

  it('Imperative API: stone.adapter.rethrowOnError set on the current adapter keeps the invocation from failing', async () => {
    const handler = async (event: IncomingEvent): Promise<Record<string, unknown>> => {
      throw new Error('the order could not be saved')
    }

    const App = defineStoneApp(handler, { logger: { resolver: recordingLogger() } }, [awsLambdaAdapterBlueprint])

    const AppConfig = defineConfig({
      afterConfigure (blueprint: IBlueprint) {
        if (blueprint.is('stone.adapter.platform', AWS_LAMBDA_PLATFORM)) {
          blueprint.set('stone.adapter.rethrowOnError', false)
        }
      }
    })

    expect(await invoke({ Records: [] }, App, AppConfig)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })
})

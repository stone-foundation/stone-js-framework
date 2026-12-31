import { ALIBABA_FC_PLATFORM } from '../../src/constants'
import { AlibabaFc } from '../../src/decorators/AlibabaFc'
import { invoke, recordingLogger } from './support'
import { alibabaFcAdapterBlueprint } from '../../src/options/AlibabaFcAdapterBlueprint'
import { StoneApp, defineStoneApp, defineConfig, type IBlueprint, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** The Buffer a Timer trigger delivers to an FC event function (a JSON document). */
const rawEvent = Buffer.from(JSON.stringify({ triggerName: 'nightly-report', triggerTime: '2026-12-21T00:00:00Z', payload: '' }))
const executionContext = { requestId: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', function: { name: 'nightly-report' }, service: { name: 'workers' }, region: 'eu-central-1' }

/**
 * The snippets of the README, run for real. Each one is copied from the README as written:
 * a snippet that stops working must fail here before it misleads someone.
 */
describe('README: What your handler returns', () => {
  it('the returned object is the response', async () => {
    @StoneApp()
    @AlibabaFc()
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { status: 'processed', steps: ['extract', 'load'] }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({
      settled: 'resolved',
      response: { status: 'processed', steps: ['extract', 'load'] }
    })
  })
})

describe('README: Failures and retries', () => {
  it('Declarative API: rethrowOnError: false in the decorator options keeps the invocation from failing', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AlibabaFc({ rethrowOnError: false })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('Declarative API: by default the invocation fails with the original error', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @AlibabaFc()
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

    const App = defineStoneApp(handler, { logger: { resolver: recordingLogger() } }, [alibabaFcAdapterBlueprint])

    const AppConfig = defineConfig({
      afterConfigure (blueprint: IBlueprint) {
        if (blueprint.is('stone.adapter.platform', ALIBABA_FC_PLATFORM)) {
          blueprint.set('stone.adapter.rethrowOnError', false)
        }
      }
    })

    expect(await invoke(rawEvent, executionContext, App, AppConfig)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })
})

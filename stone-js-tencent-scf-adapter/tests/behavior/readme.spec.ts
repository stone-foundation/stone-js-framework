import { TENCENT_SCF_PLATFORM } from '../../src/constants'
import { TencentScf } from '../../src/decorators/TencentScf'
import { invoke, recordingLogger } from './support'
import { tencentScfAdapterBlueprint } from '../../src/options/TencentScfAdapterBlueprint'
import { StoneApp, defineStoneApp, defineConfig, type IBlueprint, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** The payload a Timer trigger delivers to an SCF event function. */
const rawEvent = { Type: 'Timer', TriggerName: 'nightly-report', Time: '2026-12-21T00:00:00Z', Message: '' }
const executionContext = { request_id: 'e4d0a6b2-5f3c-4b0e-9a57-0a2b3c4d5e6f', function_name: 'nightly-report', namespace: 'default', memory_limit_in_mb: 128 }

/**
 * The snippets of the README, run for real. Each one is copied from the README as written:
 * a snippet that stops working must fail here before it misleads someone.
 */
describe('README: What your handler returns', () => {
  it('the returned object is the response', async () => {
    @StoneApp()
    @TencentScf()
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { trigger: event.get<string>('TriggerName'), status: 'processed' }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({
      settled: 'resolved',
      response: { trigger: 'nightly-report', status: 'processed' }
    })
  })
})

describe('README: Failures and retries', () => {
  it('Declarative API: rethrowOnError: false in the decorator options keeps the invocation from failing', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @TencentScf({ rethrowOnError: false })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        throw new Error('the order could not be saved')
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('Declarative API: by default the invocation fails with the original error', async () => {
    @StoneApp({ logger: { resolver: recordingLogger() } })
    @TencentScf()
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

    const App = defineStoneApp(handler, { logger: { resolver: recordingLogger() } }, [tencentScfAdapterBlueprint])

    const AppConfig = defineConfig({
      afterConfigure (blueprint: IBlueprint) {
        if (blueprint.is('stone.adapter.platform', TENCENT_SCF_PLATFORM)) {
          blueprint.set('stone.adapter.rethrowOnError', false)
        }
      }
    })

    expect(await invoke(rawEvent, executionContext, App, AppConfig)).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })
})

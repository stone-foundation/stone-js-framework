import { invoke } from './support'
import { TencentScf } from '../../src/decorators/TencentScf'
import { tencentScfAdapterBlueprint } from '../../src/options/TencentScfAdapterBlueprint'
import { StoneApp, defineStoneApp, type IncomingEvent } from '@stone-js/core'

const rawEvent = { Type: 'Timer', TriggerName: 'nightly-report', Time: '2026-12-21T00:00:00Z', Message: '' }
const executionContext = { request_id: 'e4d0a6b2-5f3c-4b0e-9a57-0a2b3c4d5e6f', function_name: 'nightly-report', namespace: 'default', memory_limit_in_mb: 128 }

/**
 * The snippets of the README, run for real. The "Usage" ones are copied from the README as written
 * before this change (a class without `handle`, an app without a handler): they must run.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @TencentScf()
    @StoneApp({ name: 'workers' })
    class Application {}

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({ settled: 'resolved' })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const App = defineStoneApp({ name: 'workers' }, [tencentScfAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toMatchObject({ settled: 'resolved' })
  })
})

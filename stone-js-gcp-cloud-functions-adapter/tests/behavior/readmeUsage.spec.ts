import { invoke } from './support'
import { GcpCloudFunctions } from '../../src/decorators/GcpCloudFunctions'
import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, type IncomingEvent } from '@stone-js/core'

const rawEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' } } }
const executionContext = undefined

/**
 * The snippets of the README, run for real. The "Usage" ones are copied from the README as written
 * before this change (a class without `handle`, an app without a handler): they must run.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @GcpCloudFunctions()
    @StoneApp({ name: 'workers' })
    class Application {}

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({ settled: 'resolved' })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const App = defineStoneApp({ name: 'workers' }, [gcpCloudFunctionsAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toMatchObject({ settled: 'resolved' })
  })
})

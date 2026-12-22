import { invoke } from './support'
import { AlibabaFc } from '../../src/decorators/AlibabaFc'
import { alibabaFcAdapterBlueprint } from '../../src/options/AlibabaFcAdapterBlueprint'
import { StoneApp, defineStoneApp, type IncomingEvent } from '@stone-js/core'

const rawEvent = Buffer.from(JSON.stringify({ triggerName: 'nightly-report', triggerTime: '2026-12-21T00:00:00Z', payload: '' }))
const executionContext = { requestId: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', function: { name: 'nightly-report' }, service: { name: 'workers' }, region: 'eu-central-1' }

/**
 * The snippets of the README, run for real. The "Usage" ones are copied from the README as written
 * before this change (a class without `handle`, an app without a handler): they must run.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @AlibabaFc()
    @StoneApp({ name: 'workers' })
    class Application {}

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({ settled: 'resolved' })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const App = defineStoneApp({ name: 'workers' }, [alibabaFcAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toMatchObject({ settled: 'resolved' })
  })
})

describe('README: Introduction', () => {
  it('the trigger input is exposed on the event metadata: a Buffer, which is what FC hands to a Node.js event function', async () => {
    const seen: Array<Record<string, unknown>> = []

    const App = defineStoneApp(async (event: IncomingEvent) => { seen.push(event.metadata) }, {}, [alibabaFcAdapterBlueprint])
    await invoke(Buffer.from(JSON.stringify({ triggerName: 'nightly-report' })), executionContext, App)

    expect(seen, 'the payload the platform delivered is nowhere on the event metadata').toHaveLength(1)
    expect(Object.keys(seen[0]), 'the metadata is empty').not.toEqual([])
  })
})

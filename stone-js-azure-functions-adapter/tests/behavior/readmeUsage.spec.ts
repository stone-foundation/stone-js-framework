import { invoke } from './support'
import { AzureFunctions } from '../../src/decorators/AzureFunctions'
import { azureFunctionsAdapterBlueprint } from '../../src/options/AzureFunctionsAdapterBlueprint'
import { StoneApp, defineStoneApp, type IncomingEvent } from '@stone-js/core'

const rawEvent = { order: 'A-1' }
const executionContext = { invocationId: '5f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', functionName: 'queue-consumer', triggerMetadata: { dequeueCount: 1, id: 'f1c5c1a2-0b2d-4d57-a3a4-5f0a2d9c1e77' } }

/**
 * The snippets of the README, run for real. The "Usage" ones are copied from the README as written
 * before this change (a class without `handle`, an app without a handler): they must run.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @AzureFunctions()
    @StoneApp({ name: 'workers' })
    class Application {}

    expect(await invoke(rawEvent, executionContext, Application)).toMatchObject({ settled: 'resolved' })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const App = defineStoneApp({ name: 'workers' }, [azureFunctionsAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toMatchObject({ settled: 'resolved' })
  })
})

describe('README: Introduction', () => {
  it('the trigger input is exposed on the event metadata: a text queue message', async () => {
    const seen: Array<Record<string, unknown>> = []

    const App = defineStoneApp(async (event: IncomingEvent) => { seen.push(event.metadata) }, {}, [azureFunctionsAdapterBlueprint])
    await invoke('order A-1', executionContext, App)

    expect(seen, 'the payload the platform delivered is nowhere on the event metadata').toHaveLength(1)
    expect(Object.keys(seen[0]), 'the metadata is empty').not.toEqual([])
  })
})

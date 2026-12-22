import { invoke } from './support'
import { azureFunctionsAdapterBlueprint } from '../../src/options/AzureFunctionsAdapterBlueprint'
import { defineStoneApp, type IncomingEvent } from '@stone-js/core'

/** A Queue Storage message, as the Azure Functions runtime hands it to a queue trigger (the JSON body, parsed). */
const rawEvent = { order: 'A-1' }
const executionContext = { invocationId: '5f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', functionName: 'queue-consumer', triggerMetadata: { dequeueCount: 1, id: 'f1c5c1a2-0b2d-4d57-a3a4-5f0a2d9c1e77' } }

/** An app whose handler returns `value`, on the real adapter and kernel. */
const returning = (value: unknown): any => defineStoneApp(
  async (_event: IncomingEvent) => value as any,
  { name: 'worker' },
  [azureFunctionsAdapterBlueprint]
)

describe('what an Azure Functions handler returns reaches the platform', () => {
  it('whole: every property of the returned object is in the response, because an output binding (`return: output.storageQueue(...)`) receives it', async () => {
    const app = defineStoneApp(async (event: IncomingEvent) => ({ order: event.get('order'), status: 'processed', items: [{ sku: 'a' }, { sku: 'b' }] }), { name: 'worker' }, [azureFunctionsAdapterBlueprint])

    expect(
      await invoke(rawEvent, executionContext, app)
    ).toEqual({ settled: 'resolved', response: { order: 'A-1', status: 'processed', items: [{ sku: 'a' }, { sku: 'b' }] } })
  })

  it('and a handler that returns nothing answers with an empty response', async () => {
    expect(await invoke(rawEvent, executionContext, returning(undefined))).toEqual({ settled: 'resolved', response: {} })
    expect(await invoke(rawEvent, executionContext, returning(null))).toEqual({ settled: 'resolved', response: {} })
  })

  it.each([
    ['a string', 'done'],
    ['a number', 42],
    ['an array', [{ id: 'a' }]],
    ['a buffer', Buffer.from('done')]
  ])('and %s is not forwarded, the response stays empty rather than becoming a mangled object', async (_label, value) => {
    expect(await invoke(rawEvent, executionContext, returning(value))).toEqual({ settled: 'resolved', response: {} })
  })
})

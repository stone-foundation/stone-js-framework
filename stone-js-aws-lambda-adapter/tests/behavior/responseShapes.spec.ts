import { invoke } from './support'
import { awsLambdaAdapterBlueprint } from '../../src/options/AwsLambdaAdapterBlueprint'
import { defineStoneApp, type IncomingEvent } from '@stone-js/core'

const rawEvent = { Records: [] }

/** An app whose handler returns `value`, on the real adapter and kernel. */
const returning = (value: unknown): any => defineStoneApp(
  async (_event: IncomingEvent) => value as any,
  { name: 'function' },
  [awsLambdaAdapterBlueprint]
)

describe('what a Lambda handler returns reaches the Lambda runtime', () => {
  it('whole: every property of the returned object is in the response, nested values untouched', async () => {
    const result = { status: 'processed', count: 3, items: [{ id: 'a' }, { id: 'b' }], meta: { retried: false } }

    expect(await invoke(rawEvent, returning(result))).toEqual({ settled: 'resolved', response: result })
  })

  it('and a handler that returns nothing answers with an empty response', async () => {
    expect(await invoke(rawEvent, returning(undefined))).toEqual({ settled: 'resolved', response: {} })
    expect(await invoke(rawEvent, returning(null))).toEqual({ settled: 'resolved', response: {} })
  })

  it.each([
    ['a string', 'done'],
    ['a number', 42],
    ['an array', [{ itemIdentifier: 'a' }]],
    ['a buffer', Buffer.from('done')]
  ])('and %s is not forwarded, the response stays empty rather than becoming a mangled object', async (_label, value) => {
    expect(await invoke(rawEvent, returning(value))).toEqual({ settled: 'resolved', response: {} })
  })
})

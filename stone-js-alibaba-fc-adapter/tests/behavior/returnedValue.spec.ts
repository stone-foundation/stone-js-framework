import { invoke } from './support'
import { alibabaFcAdapterBlueprint } from '../../src/options/AlibabaFcAdapterBlueprint'
import { defineStoneApp, type IncomingEvent } from '@stone-js/core'

/** The Buffer a Timer trigger delivers to an FC event function (a JSON document). */
const rawEvent = Buffer.from(JSON.stringify({ triggerName: 'nightly-report', triggerTime: '2026-12-21T00:00:00Z', payload: '' }))
const executionContext = { requestId: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', function: { name: 'nightly-report' }, service: { name: 'workers' }, region: 'eu-central-1' }

/** An app whose handler returns `value`, on the real adapter and kernel. */
const returning = (value: unknown): any => defineStoneApp(
  async (_event: IncomingEvent) => value as any,
  { name: 'worker' },
  [alibabaFcAdapterBlueprint]
)

describe('what an Alibaba FC handler returns reaches the platform', () => {
  it('whole: every property of the returned object is in the response, because it is the result of the invocation', async () => {
    const app = defineStoneApp(async (event: IncomingEvent) => ({ trigger: (JSON.parse(String((event.source as { rawEvent: Buffer }).rawEvent)) as { triggerName: string }).triggerName, status: 'processed', steps: ['extract', 'load'] }), { name: 'worker' }, [alibabaFcAdapterBlueprint])

    expect(
      await invoke(rawEvent, executionContext, app)
    ).toEqual({ settled: 'resolved', response: { trigger: 'nightly-report', status: 'processed', steps: ['extract', 'load'] } })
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

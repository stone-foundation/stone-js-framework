import { invoke } from './support'
import { tencentScfAdapterBlueprint } from '../../src/options/TencentScfAdapterBlueprint'
import { defineStoneApp, type IncomingEvent } from '@stone-js/core'

/** The payload a Timer trigger delivers to an SCF event function. */
const rawEvent = { Type: 'Timer', TriggerName: 'nightly-report', Time: '2026-12-21T00:00:00Z', Message: '' }
const executionContext = { request_id: 'e4d0a6b2-5f3c-4b0e-9a57-0a2b3c4d5e6f', function_name: 'nightly-report', namespace: 'default', memory_limit_in_mb: 128 }

/** An app whose handler returns `value`, on the real adapter and kernel. */
const returning = (value: unknown): any => defineStoneApp(
  async (_event: IncomingEvent) => value as any,
  { name: 'worker' },
  [tencentScfAdapterBlueprint]
)

describe('what a Tencent SCF handler returns reaches the platform', () => {
  it('whole: every property of the returned object is in the response, because it is the result of the invocation', async () => {
    const app = defineStoneApp(async (event: IncomingEvent) => ({ trigger: event.get('TriggerName'), status: 'processed', steps: ['extract', 'load'] }), { name: 'worker' }, [tencentScfAdapterBlueprint])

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

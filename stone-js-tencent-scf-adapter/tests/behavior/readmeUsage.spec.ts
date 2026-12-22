import { invoke } from './support'
import { TencentScf } from '../../src/decorators/TencentScf'
import { tencentScfAdapterBlueprint } from '../../src/options/TencentScfAdapterBlueprint'
import { StoneApp, defineStoneApp, stoneApp, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** A Timer trigger event, as SCF hands it to an event function (the JSON document, parsed). */
const rawEvent = { Type: 'Timer', TriggerName: 'nightly-report', Time: '2026-12-21T00:00:00Z', Message: '' }
const executionContext = { request_id: 'e4d0a6b2-5f3c-4b0e-9a57-0a2b3c4d5e6f', function_name: 'nightly-report', namespace: 'default', memory_limit_in_mb: 128 }

/**
 * The snippets of the README "Usage" section, run for real, and the statements of its Introduction
 * about what the event carries. Each snippet is copied from the README as written: one that stops
 * working must fail here before it misleads someone. The function entry is an ES module that exports
 * the handler: the test makes the same call and invokes what it returns.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @TencentScf()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { trigger: event.get<string>('TriggerName') }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { trigger: 'nightly-report' } })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const handler = async (event: IncomingEvent): Promise<Record<string, unknown>> => {
      return { trigger: event.get<string>('TriggerName') }
    }

    const App = defineStoneApp(handler, { name: 'workers' }, [tencentScfAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toEqual({ settled: 'resolved', response: { trigger: 'nightly-report' } })
  })

  it('run() returns the (event, context) handler that the function entry exports', async () => {
    @TencentScf()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        return { trigger: event.get<string>('TriggerName') }
      }
    }

    // The README entry is `export const main_handler = await stoneApp({ modules: [Application] }).run()`
    const mainHandler = await stoneApp({ modules: [Application] }).run<(event: unknown, context: unknown) => Promise<unknown>>()

    expect(await mainHandler(rawEvent, executionContext)).toEqual({ trigger: 'nightly-report' })
  })
})

describe('README: Introduction, what the event carries', () => {
  /** Runs one invocation and hands back the event the handler received. */
  async function receive (input: unknown): Promise<IncomingEvent> {
    const events: IncomingEvent[] = []
    const App = defineStoneApp(async (event: IncomingEvent) => { events.push(event) }, {}, [tencentScfAdapterBlueprint])

    await invoke(input, executionContext, App)

    return events[0]
  }

  it('an object event (the JSON document of a Timer trigger) has its properties as the event metadata', async () => {
    const event = await receive(rawEvent)

    expect(event.metadata).toEqual(rawEvent)
    expect(event.get<string>('TriggerName')).toBe('nightly-report')
  })

  it('an object event with nested records (a COS trigger) keeps them under their keys', async () => {
    const cos = { Records: [{ event: { eventName: 'cos:ObjectCreated:*' }, cos: { cosObject: { key: '/1250000000/bucket/report.csv' } } }] }

    const event = await receive(cos)

    expect(event.get<string>('Records.0.cos.cosObject.key')).toBe('/1250000000/bucket/report.csv')
  })

  it('a string event leaves the metadata empty, and is on event.source.rawEvent', async () => {
    const event = await receive('nightly-report')

    expect(event.metadata).toEqual({})
    expect(event.source.rawEvent).toBe('nightly-report')
  })

  it('the invocation context is on event.source.rawContext', async () => {
    const event = await receive(rawEvent)

    expect(event.source.rawContext).toBe(executionContext)
  })
})

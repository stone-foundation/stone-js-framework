import { invoke } from './support'
import { AlibabaFc } from '../../src/decorators/AlibabaFc'
import { alibabaFcAdapterBlueprint } from '../../src/options/AlibabaFcAdapterBlueprint'
import { StoneApp, defineStoneApp, stoneApp, type IncomingEvent, type IEventHandler } from '@stone-js/core'

/** The Buffer a Timer trigger delivers to an FC event function (a JSON document). */
const rawEvent = Buffer.from(JSON.stringify({ triggerName: 'nightly-report', triggerTime: '2026-12-21T00:00:00Z', payload: '' }))
const executionContext = { requestId: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', function: { name: 'nightly-report' }, service: { name: 'workers' }, region: 'eu-central-1' }

/**
 * The snippets of the README "Usage" section, run for real, and the statements of its Introduction
 * about what the event carries. Each snippet is copied from the README as written: one that stops
 * working must fail here before it misleads someone. The function entry is an ES module that exports
 * the handler: the test makes the same call and invokes what it returns.
 */
describe('README: Usage', () => {
  it('Declarative (decorator): the class of the snippet handles an invocation', async () => {
    @AlibabaFc()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        const payload = JSON.parse((event.source.rawEvent as Buffer).toString())
        return { trigger: payload.triggerName }
      }
    }

    expect(await invoke(rawEvent, executionContext, Application)).toEqual({ settled: 'resolved', response: { trigger: 'nightly-report' } })
  })

  it('Imperative (blueprint): the app of the snippet handles an invocation', async () => {
    const handler = async (event: IncomingEvent): Promise<Record<string, unknown>> => {
      const payload = JSON.parse((event.source.rawEvent as Buffer).toString())
      return { trigger: payload.triggerName }
    }

    const App = defineStoneApp(handler, { name: 'workers' }, [alibabaFcAdapterBlueprint])

    expect(await invoke(rawEvent, executionContext, App)).toEqual({ settled: 'resolved', response: { trigger: 'nightly-report' } })
  })

  it('run() returns the (event, context) handler that the function entry exports', async () => {
    @AlibabaFc()
    @StoneApp({ name: 'workers' })
    class Application implements IEventHandler<IncomingEvent> {
      async handle (event: IncomingEvent): Promise<Record<string, unknown>> {
        const payload = JSON.parse((event.source.rawEvent as Buffer).toString())
        return { trigger: payload.triggerName }
      }
    }

    // The README entry is `export const handler = await stoneApp({ modules: [Application] }).run()`
    const handler = await stoneApp({ modules: [Application] }).run<(event: unknown, context: unknown) => Promise<unknown>>()

    expect(await handler(rawEvent, executionContext)).toEqual({ trigger: 'nightly-report' })
  })
})

describe('README: Introduction, what the event carries', () => {
  /** Runs one invocation and hands back the event the handler received. */
  async function receive (input: unknown): Promise<IncomingEvent> {
    const events: IncomingEvent[] = []
    const App = defineStoneApp(async (event: IncomingEvent) => { events.push(event) }, {}, [alibabaFcAdapterBlueprint])

    await invoke(input, executionContext, App)

    return events[0]
  }

  it('a Buffer payload (what FC hands to a Node.js event function) leaves the metadata empty', async () => {
    const event = await receive(rawEvent)

    expect(event.metadata).toEqual({})
  })

  it('a Buffer payload is on event.source.rawEvent, where JSON.parse(event.source.rawEvent.toString()) reads it', async () => {
    const event = await receive(rawEvent)

    expect(event.source.rawEvent).toBe(rawEvent)
    expect(JSON.parse((event.source.rawEvent as Buffer).toString())).toEqual({ triggerName: 'nightly-report', triggerTime: '2026-12-21T00:00:00Z', payload: '' })
  })

  it('a payload that is already an object has its properties as the event metadata', async () => {
    const event = await receive({ triggerName: 'nightly-report' })

    expect(event.metadata).toEqual({ triggerName: 'nightly-report' })
    expect(event.get<string>('triggerName')).toBe('nightly-report')
  })

  it('the invocation context is on event.source.rawContext', async () => {
    const event = await receive(rawEvent)

    expect(event.source.rawContext).toBe(executionContext)
  })
})

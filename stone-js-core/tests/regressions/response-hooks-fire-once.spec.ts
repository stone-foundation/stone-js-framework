import { Kernel } from '../../src/Kernel'
import { Config } from '@stone-js/config'
import { Logger } from '../../src/logger/Logger'
import { Container } from '@stone-js/service-container'
import { EventEmitter } from '../../src/events/EventEmitter'
import { IncomingEvent } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'
import { defaultResponseResolver } from '../../src/resolvers'

/**
 * Each lifecycle hook is raised once per thing it announces.
 *
 * `onPreparingResponse` and `onResponsePrepared` announce that a response is being prepared, and
 * `onExecutingErrorHandler` that an error handler is about to run. The kernel prepares a response
 * where the handler answered and again at the end of the middleware pipeline (a middleware may have
 * answered with a response nobody prepared), and handles an error where it was thrown and again
 * where the pipeline catches it. When the response resolver of the platform gives back the base
 * `OutgoingResponse`, which is what the default one does, the second pass translated it again into
 * a new, unprepared response and prepared that one too, so a hook that counts, bills or traces saw
 * every response twice. An error nobody handles went through the error hook twice on its way up.
 *
 * Everything here is a real kernel, a real container and real events, with the default resolver.
 */

class TestEvent extends IncomingEvent {
  static create (): TestEvent {
    return new TestEvent({ source: { platform: 'test', rawEvent: '', rawContext: '' } })
  }
}

interface Run {
  hooks: string[]
  response?: OutgoingResponse
  thrown?: unknown
}

/** One event through a kernel whose blueprint is the given one, with every response and error hook recorded. */
async function run (blueprint: Config, event = TestEvent.create()): Promise<Run> {
  const hooks: string[] = []
  const names = ['onExecutingEventHandler', 'onPreparingResponse', 'onResponsePrepared', 'onExecutingErrorHandler']

  for (const name of names) { blueprint.set(`stone.lifecycleHooks.${name}`, [() => { hooks.push(name) }]) }
  blueprint.setIf('stone.kernel.responseResolver', defaultResponseResolver)
  Logger.init(blueprint)

  const kernel = Kernel.create<TestEvent, OutgoingResponse>({
    blueprint,
    container: Container.create(),
    eventEmitter: EventEmitter.create()
  })

  await kernel.onInit()

  try {
    return { hooks, response: await kernel.handle(event) }
  } catch (thrown) {
    return { hooks, thrown }
  }
}

const withHandler = (handler: () => unknown): Config => Config.create().set('stone.kernel.eventHandler', handler)

describe('a response is prepared, and announced, once', () => {
  it('when the handler answers with a bare value', async () => {
    const { hooks, response } = await run(withHandler(() => ({ ok: true })))

    expect(response?.content).toEqual({ ok: true })
    expect(hooks).toEqual(['onExecutingEventHandler', 'onPreparingResponse', 'onResponsePrepared'])
  })

  it('when the handler answers with the base response', async () => {
    const { hooks, response } = await run(withHandler(() => OutgoingResponse.create({ content: 'base' })))

    expect(response?.content).toBe('base')
    expect(hooks.filter((name) => name === 'onPreparingResponse')).toHaveLength(1)
    expect(hooks.filter((name) => name === 'onResponsePrepared')).toHaveLength(1)
  })

  it('when the handler answers with nothing at all', async () => {
    const { hooks } = await run(withHandler(() => undefined))

    expect(hooks.filter((name) => name === 'onPreparingResponse')).toHaveLength(1)
    expect(hooks.filter((name) => name === 'onResponsePrepared')).toHaveLength(1)
  })

  it('when the error handler answers for the handler that failed', async () => {
    const blueprint = withHandler(() => { throw new Error('bad') })
    blueprint.set('stone.kernel.errorHandlers.default', { module: () => OutgoingResponse.create({ content: 'sorry', statusCode: 500 }) })

    const { hooks, response } = await run(blueprint)

    expect(response?.content).toBe('sorry')
    expect(hooks).toEqual(['onExecutingEventHandler', 'onExecutingErrorHandler', 'onPreparingResponse', 'onResponsePrepared'])
  })

  it('and still prepares a response a middleware built and nobody prepared', async () => {
    class Unprepared extends OutgoingResponse {
      prepare (): this { this.setContent('prepared by the kernel'); return this.setPrepared(true) }
    }
    const blueprint = withHandler(() => 'never reached')
    blueprint.set('stone.kernel.middleware', [{ module: () => async () => Unprepared.create({ content: 'raw' }), isFactory: true }])

    const { hooks, response } = await run(blueprint)

    expect(response?.content).toBe('prepared by the kernel')
    expect(hooks).toEqual(['onPreparingResponse', 'onResponsePrepared'])
  })

  it('and still prepares each answer of the next event, from the same container', async () => {
    const blueprint = withHandler(() => 'again')
    Logger.init(blueprint)
    const container = Container.create()
    const hooks: string[] = []
    blueprint.set('stone.lifecycleHooks.onPreparingResponse', [() => { hooks.push('prepared') }])
    blueprint.set('stone.kernel.responseResolver', defaultResponseResolver)

    const kernel = Kernel.create<TestEvent, OutgoingResponse>({ blueprint, container, eventEmitter: EventEmitter.create() })
    await kernel.onInit()
    await kernel.handle(TestEvent.create())
    await kernel.handle(TestEvent.create())

    expect(hooks).toEqual(['prepared', 'prepared'])
  })
})

describe('an error is announced to the error hook once', () => {
  it('when no handler is registered for it, and it reaches the adapter as it was thrown', async () => {
    const failure = new Error('nobody handles this')

    const { hooks, thrown } = await run(withHandler(() => { throw failure }))

    expect(thrown).toBe(failure)
    expect(hooks.filter((name) => name === 'onExecutingErrorHandler')).toHaveLength(1)
  })

  it('when the error handler throws the same error back', async () => {
    const failure = new Error('rethrown')
    const blueprint = withHandler(() => { throw failure })
    blueprint.set('stone.kernel.errorHandlers.default', { module: () => { throw failure } })

    const { hooks, thrown } = await run(blueprint)

    expect(thrown).toBe(failure)
    expect(hooks.filter((name) => name === 'onExecutingErrorHandler')).toHaveLength(1)
  })

  it('when what was thrown is not an error object, which JavaScript allows', async () => {
    const { hooks, thrown } = await run(withHandler(() => { throw 'a plain string' })) // eslint-disable-line no-throw-literal

    expect(thrown).toBe('a plain string')
    expect(hooks.filter((name) => name === 'onExecutingErrorHandler')).toHaveLength(1)
  })

  it('and announces a different error the handler fails with, which is another error', async () => {
    const first = new Error('first')
    const second = new Error('second')
    const blueprint = withHandler(() => { throw first })
    blueprint.set('stone.kernel.errorHandlers.default', { module: (error: Error) => { if (error === first) { throw second } return OutgoingResponse.create({ content: 'second handled' }) } })

    const { hooks, response } = await run(blueprint)

    expect(response?.content).toBe('second handled')
    expect(hooks.filter((name) => name === 'onExecutingErrorHandler')).toHaveLength(2)
  })

  it('and announces an error thrown by a middleware, which the handler never saw', async () => {
    const blueprint = withHandler(() => 'never reached')
    blueprint.set('stone.kernel.middleware', [{ module: () => async () => { throw new Error('from middleware') }, isFactory: true }])
    blueprint.set('stone.kernel.errorHandlers.default', { module: () => OutgoingResponse.create({ content: 'handled', statusCode: 500 }) })

    const { hooks, response } = await run(blueprint)

    expect(response?.content).toBe('handled')
    expect(hooks.filter((name) => name === 'onExecutingErrorHandler')).toHaveLength(1)
  })
})

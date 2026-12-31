import { jsonHttpResponse } from '@stone-js/http-core'
import { OutgoingResponse, defineHookListener, stoneBlueprint } from '@stone-js/core'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

/** A provider that cannot boot: its `boot()` runs inside the kernel's `onHandlingEvent` hook. */
const unbootableProvider = {
  stone: { providers: [{ module: () => ({ boot () { throw new Error('boot failed: database unreachable') } }), isFactory: true }] }
}

/** The platform's own error handler: it turns a failure into a 500 on the raw response. */
const platformWithAnErrorHandler = {
  stone: {
    adapters: [{
      platform: 'acme',
      default: true,
      current: true,
      middleware: [],
      errorHandlers: {
        default: {
          module: (_error: Error, context: any) => context.rawResponseBuilder
            .add('statusCode', 500)
            .add('statusMessage', 'Internal Server Error')
            .add('headers', new Headers({ 'Content-Type': 'text/plain' })), // a platform's own option: not part of the response
          isFunction: true
        }
      }
    }]
  }
}

describe('createTestApp, when the failure happens before the event handler', () => {
  it('answers with what the adapter error handler produced, never with undefined', async () => {
    // Production answers with the error handler's response. The test adapter returns
    // `context.outgoingResponse`, which is not set when the failure precedes the handler, so the
    // response the error handler built is dropped and `send()` resolves `undefined`: an assertion on
    // `response.statusCode` then dies with a TypeError that names nothing about the real cause.
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        unbootableProvider,
        platformWithAnErrorHandler,
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    const response: OutgoingResponse | undefined = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(response?.statusCode).toBe(500)
  })

  it('answers with an OutgoingResponse that carries the status the error handler chose', async () => {
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        unbootableProvider,
        platformWithAnErrorHandler,
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    const response = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(response).toBeInstanceOf(OutgoingResponse)
    expect(response.statusCode).toBe(500)
    expect(response.statusMessage).toBe('Internal Server Error')
  })

  it('keeps answering each request alike: a failure does not leak into the next send', async () => {
    let boots = 0
    const flakyProvider = {
      stone: {
        providers: [{
          module: () => ({ boot () { if (++boots === 1) { throw new Error('first boot fails') } } }),
          isFactory: true
        }]
      }
    }
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        flakyProvider,
        platformWithAnErrorHandler,
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    const first = await app.send(makeIncomingHttpEvent({ url: '/' }))
    const second = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect([first.statusCode, second.statusCode]).toEqual([500, 200])
  })

  it('still ends the event with onTerminate when the failure comes before the event handler', async () => {
    // The kernel raises `onTerminate` whether the event succeeded or not: it is where a log is
    // flushed and a connection closed, and a failed event leaks them most.
    const seen: string[] = []
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        unbootableProvider,
        platformWithAnErrorHandler,
        defineHookListener(() => { seen.push('onTerminate') }, { name: 'onTerminate' }),
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(seen).toEqual(['onTerminate'])
  })
})

import { jsonHttpResponse } from '@stone-js/http-core'
import { OutgoingResponse, stoneBlueprint } from '@stone-js/core'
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
        default: { module: (_error: Error, context: any) => context.rawResponseBuilder.add('statusCode', 500), isFunction: true }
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
})

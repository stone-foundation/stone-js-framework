import { jsonHttpResponse } from '@stone-js/http-core'
import { defineHookListener, stoneBlueprint } from '@stone-js/core'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

describe('createTestApp, the lifecycle of one event', () => {
  it('runs the same hooks production runs, onTerminate included', async () => {
    // Every production adapter ends an event through `Adapter.buildRawResponse`, which raises the
    // kernel's `onTerminate` (log flush, connection close). The test adapter overrides it and never
    // does, so a hook that releases a resource per event is silently skipped by every suite, and a
    // leak it would reveal never shows.
    const seen: string[] = []
    const names = ['onInit', 'onHandlingEvent', 'onEventHandled', 'onTerminate'] as const
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        ...names.map((name) => defineHookListener(() => { seen.push(name) }, { name })),
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(seen).toEqual(['onInit', 'onHandlingEvent', 'onEventHandled', 'onTerminate'])
  })

  it('raises onTerminate once per event, so a per-event resource is released as often as it is taken', async () => {
    let open = 0
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        defineHookListener(() => { open++ }, { name: 'onInit' }),
        defineHookListener(() => { open-- }, { name: 'onTerminate' }),
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    await app.send(makeIncomingHttpEvent({ url: '/' }))
    await app.send(makeIncomingHttpEvent({ url: '/' }))
    await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(open).toBe(0)
  })

  it('raises onTerminate after the response is built, so the hook sees a finished event', async () => {
    const order: string[] = []
    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        defineHookListener(() => { order.push('onEventHandled') }, { name: 'onEventHandled' }),
        defineHookListener(() => { order.push('onTerminate') }, { name: 'onTerminate' }),
        { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }
      ]
    })

    const response = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(response.json()).toEqual({ ok: true })
    expect(order).toEqual(['onEventHandled', 'onTerminate'])
  })
})

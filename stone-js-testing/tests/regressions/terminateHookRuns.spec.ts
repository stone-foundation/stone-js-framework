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
})

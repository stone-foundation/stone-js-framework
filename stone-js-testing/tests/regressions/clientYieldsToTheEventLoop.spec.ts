import { setImmediate } from 'node:timers'
import { jsonHttpResponse } from '@stone-js/http-core'
import { stoneBlueprint } from '@stone-js/core'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

describe('TestClient.send, in a long run of requests', () => {
  it('lets the event loop turn, so timers and worker messages are not starved', async () => {
    // `dispatch` is a chain of promises with no macrotask boundary: a loop of `await send()` never
    // returns to the event loop, so a timer due in a millisecond does not fire until the whole loop
    // is over, and a test worker that cannot answer its parent's pings is killed as unresponsive.
    const app = await createTestApp({
      envFile: false,
      modules: [stoneBlueprint, { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }]
    })

    let turns = 0
    const ticker = setInterval(() => { turns++ }, 1)

    try {
      for (let index = 0; index < 2000; index++) {
        await app.send(makeIncomingHttpEvent({ url: '/' }))
      }
    } finally {
      clearInterval(ticker)
    }

    expect(turns).toBeGreaterThan(0)
  })

  it('lets a task queued before the call run before the response comes back', async () => {
    // The same defect, without a clock: a callback queued with `setImmediate` before `send()` can
    // only run if `send()` gives the event loop a turn before it resolves.
    const app = await createTestApp({
      envFile: false,
      modules: [stoneBlueprint, { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }]
    })

    let ran = false
    setImmediate(() => { ran = true })

    await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(ran).toBe(true)
  })

  it('still answers when the suite has replaced the timers with fake ones', async () => {
    // The turn it gives the event loop must not wait on a clock the test controls: `send()` would
    // hang for ever under `vi.useFakeTimers()`, which a suite that fakes time uses on every test.
    const app = await createTestApp({
      envFile: false,
      modules: [stoneBlueprint, { stone: { kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) } } }]
    })

    vi.useFakeTimers()

    try {
      const response = await app.send(makeIncomingHttpEvent({ url: '/' }))

      expect(response.json()).toEqual({ ok: true })
    } finally {
      vi.useRealTimers()
    }
  })
})

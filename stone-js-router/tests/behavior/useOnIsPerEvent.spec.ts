import { defineStoneApp, IContainer } from '@stone-js/core'
import { Router } from '../../src/Router'
import { defineRoutes } from '../../src/blueprint/KernelUtils'
import { routerBlueprint } from '../../src/options/RouterBlueprint'
// The real application, booted in memory and reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { createTestApp } from '../../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../../stone-js-http-core/src/options/HttpConfig'

/**
 * `router.useOn()` adds middleware to a route for the event that asks, and for no other.
 *
 * The router is built again for every event, from the route definitions of the application's Blueprint,
 * which the process shares between events. `useOn()` wrote the middleware onto those shared definition
 * objects as well as onto the route it had just built, so every later event built its routes from a
 * definition that carried the middleware of every event before it: the hundredth request ran the
 * middleware of the ninety-nine requests that came before it, with whatever each of them had captured,
 * for as long as the process lived.
 *
 * Real application, real router, real kernel, one event after another. Nothing is mocked.
 */

/** Which events' middleware ran, for the request in progress. */
let ran: number[] = []
let events = 0

/** A provider that, for each event it boots in, adds that event's own middleware to the route `tasks`. */
class AddsMiddleware {
  constructor (private readonly container: IContainer) {}

  boot (): void {
    const owner = ++events
    this.container.make<Router>(Router).useOn('tasks', (async (event: unknown, next: (event: unknown) => Promise<unknown>) => {
      ran.push(owner)
      return await next(event)
    }) as never)
  }
}

const start = async (): ReturnType<typeof createTestApp> => await createTestApp({
  envFile: false,
  modules: [defineStoneApp({ name: 'UseOnPerEvent' }, [
    httpCoreBlueprint,
    routerBlueprint,
    defineRoutes([[() => 'tasks', { name: 'tasks', path: '/tasks', method: 'GET' }]] as never),
    { stone: { providers: [{ module: AddsMiddleware, isClass: true }] } } as never
  ])] as never
})

/** One request: which events' middleware ran for it. */
const request = async (app: Awaited<ReturnType<typeof start>>): Promise<number[]> => {
  ran = []
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))
  expect(response.content).toBe('tasks')
  return ran
}

describe('router.useOn() in a provider that runs for every event', () => {
  beforeEach(() => { events = 0 })

  it('runs the middleware of the event in progress, and only that one', async () => {
    const app = await start()

    const seen = [await request(app), await request(app), await request(app), await request(app)]

    expect(seen).toEqual([[1], [2], [3], [4]])
  })

  it('does not hand the middleware of one application to the next one built from the same declarations', async () => {
    const first = await start()
    await request(first)
    await request(first)

    events = 0
    const second = await start()

    expect(await request(second)).toEqual([1])
  })
})

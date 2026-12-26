import { StoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { RateLimit } from '../../src/decorators/RateLimit'
import { Throttle } from '../../src/decorators/Throttle'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const onceAMinute = Throttle({ max: 1, window: 60, by: 'address' }) as unknown as MethodDecoration

const reached: string[] = []

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@RateLimit()
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @onceAMinute
  handle (): void {
    reached.push('handler')
  }
}

/**
 * What `@Throttle` needs in order to throttle anything, measured on a real application booted in memory
 * and sent real requests through the full kernel. The budget is read by a middleware registered on the
 * router's middleware, so an application with no router has nothing that enforces it. This pins that, so
 * the day it changes, it changes in the open, and so the JSDoc of the decorator says what is true.
 */
describe('@Throttle is read by the router middleware, and by nothing else', () => {
  it('without a router: the budget is read by nobody, and a handler allowed once a minute runs every time', async () => {
    const app = await createTestApp({ modules: [SingleHandler], envFile: false })

    for (let call = 0; call < 3; call++) { await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' })) }

    expect(reached).toEqual(['handler', 'handler', 'handler'])
  })
})

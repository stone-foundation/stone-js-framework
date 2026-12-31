import { StoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Auth } from '../../src/decorators/Auth'
import { Protect } from '../../src/decorators/Protect'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const protect = Protect() as unknown as MethodDecoration

const reached: string[] = []

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@Auth({ secret: 'a-secret-that-is-long-enough-for-hs256-0123456789' })
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @protect
  handle (): void {
    reached.push('handler')
  }
}

/**
 * What `@Protect` needs in order to protect anything, measured on a real application booted in memory and
 * sent a real request through the full kernel. The requirement is read by a middleware registered on the
 * router's middleware, so an application with no router has nothing that enforces it. This pins that, so
 * the day it changes, it changes in the open, and so the JSDoc of the decorator says what is true.
 */
describe('@Protect is read by the router middleware, and by nothing else', () => {
  it('without a router: the requirement is read by nobody, and a caller who is not authenticated reaches the handler', async () => {
    const app = await createTestApp({ modules: [SingleHandler], envFile: false })

    await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(reached).toEqual(['handler'])
  })
})

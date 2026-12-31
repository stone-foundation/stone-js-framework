import { StoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Authz } from '../../src/decorators/Authz'
import { Can } from '../../src/decorators/Can'
import { type AbilityResolver } from '../../src/declarations'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const canUpdatePost = Can('update', 'Post') as unknown as MethodDecoration

/** An ability that allows nothing. */
const denyEverything = (() => ({ can: () => false, cannot: () => true })) as unknown as AbilityResolver

const reached: string[] = []

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@Authz({ resolveAbility: denyEverything })
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @canUpdatePost
  handle (): void {
    reached.push('handler')
  }
}

/**
 * What `@Can` needs in order to enforce anything, measured on a real application booted in memory and
 * sent a real request through the full kernel, with an ability that allows nothing. The rule is read by a
 * middleware registered on the router's middleware, so an application with no router has nothing that
 * enforces it. This pins that, so the day it changes, it changes in the open, and so the JSDoc of the
 * decorator says what is true.
 */
describe('@Can is read by the router middleware, and by nothing else', () => {
  it('without a router: the rule is read by nobody, and a caller the ability denies reaches the handler', async () => {
    const app = await createTestApp({ modules: [SingleHandler], envFile: false })

    await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(reached).toEqual(['handler'])
  })
})

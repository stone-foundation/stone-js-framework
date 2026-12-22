import { z } from 'zod'
import { StoneApp } from '@stone-js/core'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Controller, Get, Routing } from '@stone-js/router'
import { Returns } from '../../src/decorators/Returns'
import { Resources } from '../../src/decorators/Resources'
import { defineResource } from '../../src/defineResource'

const userResource = defineResource({ schema: z.object({ id: z.number(), name: z.string() }) })
const model = { id: 1, name: 'Ada', passwordHash: 'not-for-anyone' }

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const returnsUser = Returns(userResource) as unknown as MethodDecoration
const onGetUser = Get('/users/1') as unknown as MethodDecoration

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@Resources()
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @returnsUser
  handle (): object {
    return model
  }
}

/** The same declaration on a controller method: a router dispatches to it. */
@Controller()
class Users {
  @onGetUser
  @returnsUser
  show (): object {
    return model
  }
}

@Resources()
@Routing()
@StoneApp({ name: 'routed' })
class Routed {}

/**
 * What `@Returns` needs in order to do anything, measured on real applications booted in memory and
 * sent real events through the full kernel. The decorator records the declaration on the handler; the
 * resource middleware that reads it is registered on the router's middleware, so an application without
 * a router has nothing that reads it. This pins that, so the day it changes, it changes in the open, and
 * so the JSDoc of the decorator says what is true.
 */
describe('@Returns is read by the router middleware, and by nothing else', () => {
  it('with a router: the handler returns its model whole and the resource decides what leaves', async () => {
    const app = await createTestApp({ modules: [Routed, Users], envFile: false })

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/users/1' }))

    expect(response.json()).toEqual({ id: 1, name: 'Ada' })
  })

  it('without a router: the declaration is read by nobody, and the whole model leaves, hidden field included', async () => {
    const app = await createTestApp({ modules: [SingleHandler], envFile: false })

    const response = await app.send(makeIncomingEvent())

    expect(response.content).toEqual(model)
  })
})

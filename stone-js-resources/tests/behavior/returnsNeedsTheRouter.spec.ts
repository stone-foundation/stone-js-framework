import { z } from 'zod'
import { SetupError, StoneApp } from '@stone-js/core'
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

/** The same application with nothing declared on its handler. */
@Resources()
@StoneApp({ name: 'single-handler-undeclared' })
class UndeclaredHandler {
  handle (): object {
    return model
  }
}

/**
 * What `@Returns` needs in order to do anything, measured on real applications booted in memory and
 * sent real events through the full kernel. The decorator records the declaration on the handler; the
 * resource middleware that reads it is registered on the router's middleware, so an application without
 * a router has nothing that reads it. It used to be ignored in silence: the whole model left, hidden
 * field included. It is now refused when the application starts.
 */
describe('@Returns is read by the router middleware, and an application without one is refused', () => {
  it('with a router: the handler returns its model whole and the resource decides what leaves', async () => {
    const app = await createTestApp({ modules: [Routed, Users], envFile: false })

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/users/1' }))

    expect(response.json()).toEqual({ id: 1, name: 'Ada' })
  })

  it('without a router: the application stops at start, naming the handler, the declaration and what to enable', async () => {
    const error = await createTestApp({ modules: [SingleHandler], envFile: false }).then(() => undefined, (e: Error) => e)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('SingleHandler')
    expect(error?.message).toContain('`@Returns`')
    expect(error?.message).toContain('no router')
    expect(error?.message).toContain('@Routing()')
  })

  it('still refuses a handler that has no name to give', async () => {
    // A class made on the fly has none: the message says what it is, and nothing less.
    Object.defineProperty(SingleHandler, 'name', { value: '' })

    const error = await createTestApp({ modules: [SingleHandler], envFile: false }).then(() => undefined, (e: Error) => e)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('The application handler carries')
  })

  it('without a router and with nothing declared on the handler: the application starts', async () => {
    const app = await createTestApp({ modules: [UndeclaredHandler], envFile: false })

    const response = await app.send(makeIncomingEvent())

    expect(response.content).toEqual(model)
  })
})

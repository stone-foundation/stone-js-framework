import { z } from 'zod'
import { SetupError, StoneApp, type IncomingEvent } from '@stone-js/core'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { type IncomingHttpEvent } from '@stone-js/http-core'
import { Controller, Post, Routing } from '@stone-js/router'
import { Validate } from '../../src/decorators/Validate'
import { Validation } from '../../src/decorators/Validation'

const User = z.object({ name: z.string() })

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const validated = Validate(User) as unknown as MethodDecoration
const onPostUsers = Post('/users') as unknown as MethodDecoration

/** What the handlers received: a handler that is reached has pushed what it was given. */
const reached: unknown[] = []

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@Validation()
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @validated
  handle (event: IncomingEvent): void {
    reached.push(event.get('body'))
  }
}

/** The same declaration on a controller method: a router dispatches to it. */
@Controller()
class Users {
  @onPostUsers
  @validated
  create (event: IncomingHttpEvent): void {
    reached.push(event.getBody())
  }
}

@Validation()
@Routing()
@StoneApp({ name: 'routed' })
class Routed {}

/** The same application with nothing declared on its handler. */
@Validation()
@StoneApp({ name: 'single-handler-undeclared' })
class UndeclaredHandler {
  handle (event: IncomingEvent): void {
    reached.push(event.get('body'))
  }
}

/**
 * What `@Validate` needs in order to do anything, measured on real applications booted in memory and
 * sent real events through the full kernel. The decorator records the declaration on the handler; the
 * validation middleware that reads it is registered on the router's middleware, so an application
 * without a router has nothing that reads it. It used to be ignored in silence: a body that breaks
 * the schema reached the handler. It is now refused when the application starts.
 */
describe('@Validate is read by the router middleware, and an application without one is refused', () => {
  beforeEach(() => { reached.length = 0 })

  it('with a router: a body that breaks the schema is refused before the handler runs', async () => {
    const app = await createTestApp({ modules: [Routed, Users], envFile: false })

    await expect(app.send(makeIncomingHttpEvent({ method: 'POST', url: '/users', body: { name: 42 } })))
      .rejects.toThrow('The error handler for ValidationError is not provided')
    expect(reached).toEqual([])
  })

  it('with a router: a valid body reaches the handler', async () => {
    const app = await createTestApp({ modules: [Routed, Users], envFile: false })

    await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/users', body: { name: 'Ada' } }))

    expect(reached).toEqual([{ name: 'Ada' }])
  })

  it('without a router: the application stops at start, naming the handler, the declaration and what to enable', async () => {
    const error = await createTestApp({ modules: [SingleHandler], envFile: false }).then(() => undefined, (e: Error) => e)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('SingleHandler')
    expect(error?.message).toContain('`@Validate`')
    expect(error?.message).toContain('no router')
    expect(error?.message).toContain('@Routing()')
    expect(reached).toEqual([])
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

    await app.send(makeIncomingEvent({ body: { name: 42 } }))

    expect(reached).toEqual([{ name: 42 }])
  })
})

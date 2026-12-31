import { SetupError, StoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Routing } from '@stone-js/router'
import { Auth } from '../../src/decorators/Auth'
import { Protect } from '../../src/decorators/Protect'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const protect = Protect() as unknown as MethodDecoration

const reached: string[] = []

const SECRET = 'a-secret-that-is-long-enough-for-hs256-0123456789'

/** A handler that is the whole application: no router, so nothing dispatches to it by route. */
@Auth({ secret: SECRET })
@StoneApp({ name: 'single-handler' })
class SingleHandler {
  @protect
  handle (): void {
    reached.push('handler')
  }
}

/** The same application with nothing declared on its handler. */
@Auth({ secret: SECRET })
@StoneApp({ name: 'single-handler-undeclared' })
class UndeclaredHandler {
  handle (): void {
    reached.push('handler')
  }
}

/** The same handler, now with a router in play: nothing is the one handler any more. */
@Auth({ secret: SECRET })
@Routing()
@StoneApp({ name: 'routed' })
class Routed {
  @protect
  handle (): void {
    reached.push('handler')
  }
}

/**
 * What `@Protect` needs in order to protect anything. The requirement is read by a middleware registered
 * on the router's middleware, so an application with no router has nothing that enforces it. It used to
 * be ignored in silence: the handler answered a caller who was not authenticated. It is now refused when
 * the application starts, measured on real applications booted in memory.
 */
describe('@Protect on the one handler of an application with no router', () => {
  beforeEach(() => { reached.length = 0 })

  it('stops the application at start, naming the handler, the declaration and what to enable', async () => {
    const error = await createTestApp({ modules: [SingleHandler], envFile: false }).then(() => undefined, (e: Error) => e)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('SingleHandler')
    expect(error?.message).toContain('`@Protect`')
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

  it('starts an application whose handler declares nothing', async () => {
    const app = await createTestApp({ modules: [UndeclaredHandler], envFile: false })

    await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(reached).toEqual(['handler'])
  })

  it('does not stop an application that has the router', async () => {
    await expect(createTestApp({ modules: [Routed], envFile: false })).resolves.toBeDefined()
  })
})

import { SetupError, StoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Routing } from '@stone-js/router'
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

/** The same application with nothing declared on its handler. */
@RateLimit()
@StoneApp({ name: 'single-handler-undeclared' })
class UndeclaredHandler {
  handle (): void {
    reached.push('handler')
  }
}

/** The same handler, now with a router in play: nothing is the one handler any more. */
@RateLimit()
@Routing()
@StoneApp({ name: 'routed' })
class Routed {
  @onceAMinute
  handle (): void {
    reached.push('handler')
  }
}

/**
 * What `@Throttle` needs in order to throttle anything. The budget is read by a middleware registered on
 * the router's middleware, so an application with no router has nothing that enforces it. It used to be
 * ignored in silence: a handler allowed once a minute ran every time. It is now refused when the
 * application starts, measured on real applications booted in memory.
 */
describe('@Throttle on the one handler of an application with no router', () => {
  beforeEach(() => { reached.length = 0 })

  it('stops the application at start, naming the handler, the declaration and what to enable', async () => {
    const error = await createTestApp({ modules: [SingleHandler], envFile: false }).then(() => undefined, (e: Error) => e)

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('SingleHandler')
    expect(error?.message).toContain('`@Throttle`')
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

  it('starts an application whose handler declares nothing, and does not throttle it', async () => {
    const app = await createTestApp({ modules: [UndeclaredHandler], envFile: false })

    for (let call = 0; call < 3; call++) { await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' })) }

    expect(reached).toEqual(['handler', 'handler', 'handler'])
  })

  it('does not stop an application that has the router', async () => {
    await expect(createTestApp({ modules: [Routed], envFile: false })).resolves.toBeDefined()
  })
})

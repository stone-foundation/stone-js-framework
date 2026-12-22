import { Config } from '@stone-js/config'
import { MemoryRateLimiter } from '../../src/drivers/MemoryRateLimiter'
import { RateLimitManager } from '../../src/RateLimitManager'
import { RateLimitServiceProvider } from '../../src/RateLimitServiceProvider'
import { defaultKernelResolver, Logger, IncomingEvent, OutgoingResponse } from '@stone-js/core'

/**
 * A limiter that counts in a store the application owns (a table, a client the application already
 * built) needs that client, and the application's client lives in the container. The factory a
 * limiter is declared with is called with its configuration and nothing else, so the only way to
 * reach the container is to register the limiter by hand from a provider, which is the workaround
 * the module itself says does not survive.
 */
describe('a limiter declared with a factory', () => {
  afterEach(() => { RateLimitManager.setInstance(undefined) })

  it('receives the container it is built in, to reach the services of the application', async () => {
    const received: unknown[][] = []
    const blueprint = Config.create()
    blueprint.set('stone.providers', [{ module: RateLimitServiceProvider, isClass: true }])
    blueprint.set('stone.rateLimit', {
      default: 'owned',
      limiters: [{ name: 'owned', factory: (...args: unknown[]) => { received.push(args); return MemoryRateLimiter.create() } }]
    })
    Logger.init(blueprint)

    const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
    await kernel.onInit()
    await RateLimitManager.getInstance()?.hit('k', 1, 60_000)

    expect(received).toHaveLength(1)
    const container = received[0][1] as { make?: unknown } | undefined
    expect(typeof container?.make, 'the factory was called with its configuration only').toBe('function')
  })
})

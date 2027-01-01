import { Config } from '@stone-js/config'
import { MemoryRateLimiter } from '../src/drivers/MemoryRateLimiter'
import { RateLimitManager } from '../src/RateLimitManager'
import { RateLimitConfigurationError } from '../src/errors/RateLimitConfigurationError'
import { RateLimitServiceProvider } from '../src/RateLimitServiceProvider'
import { defaultKernelResolver, Logger, IncomingEvent, OutgoingResponse } from '@stone-js/core'

/**
 * The framework keeps no state between two events. The provider used to publish each event's manager
 * in a static field, and the route middleware fell back on it when its container had none, so a
 * budget could be counted by the limiters of whichever event booted last. What an event uses is what
 * its own container hands it.
 */

/** What the kernel does for one event, with its own configuration: the manager its container holds. */
async function bootEvent (limiters: Array<{ name: string, factory: () => unknown }>): Promise<RateLimitManager> {
  const blueprint = Config.create()
  blueprint.set('stone.providers', [{ module: RateLimitServiceProvider, isClass: true }])
  blueprint.set('stone.rateLimit', { limiters })
  Logger.init(blueprint)

  const kernel = defaultKernelResolver<IncomingEvent, OutgoingResponse>(blueprint)
  await kernel.onInit()

  return (kernel as unknown as { container: { make: (key: unknown) => RateLimitManager } }).container.make(RateLimitManager)
}

describe('the limiters are built for each event and kept by no process', () => {
  it('gives each event its own manager, and a later event does not replace an earlier one', async () => {
    const first = await bootEvent([{ name: 'first-only', factory: () => MemoryRateLimiter.create({ name: 'first-only' }) }])
    const second = await bootEvent([{ name: 'second-only', factory: () => MemoryRateLimiter.create({ name: 'second-only' }) }])

    expect(first).not.toBe(second)
    expect(first.limiter('first-only')).toBeDefined()
    expect(() => first.limiter('second-only')).toThrow(RateLimitConfigurationError)
    expect(second.limiter('second-only')).toBeDefined()
    expect(() => second.limiter('first-only')).toThrow(RateLimitConfigurationError)
  })

  it('has no accessor through which an event could leave its manager behind', async () => {
    await bootEvent([])

    expect('getInstance' in RateLimitManager).toBe(false)
    expect('setInstance' in RateLimitManager).toBe(false)
  })
})

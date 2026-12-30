import { jsonHttpResponse } from '@stone-js/http-core'
import { Service, StoneApp, defineService } from '@stone-js/core'
import { createTestApp } from '../src/createTestApp'
import { makeIncomingHttpEvent } from '../src/http'

/**
 * A real application whose handler depends on services the application registered with an alias,
 * the three ways a service is declared: a decorated class, an imperative class and a factory.
 * Each one is reachable by a plain alias and by a prefixed alias, and the two classes also by the
 * class itself, which is how a provider or a middleware asks for it.
 *
 * The question is always the same: when a test substitutes the service, does the code under test
 * get the fake, however it asks for it?
 */

@Service({ alias: ['greeter', 'service:greeter'] })
class Greeter {
  greet (): string { return 'the real greeter' }
}

class Clock {
  now (): string { return 'the real clock' }
}

const clockService = defineService(Clock, { alias: ['clock', 'service:clock'], isClass: true })

const mailerService = defineService(
  () => ({ send: () => 'the real mailer' }),
  { alias: ['mailer', 'service:mailer'], isFactory: true }
)

@StoneApp({ name: 'AliasedServices' })
class Application {
  private readonly container: any
  private readonly greeter: Greeter
  private readonly clock: Clock
  private readonly mailer: { send: () => string }

  constructor ({ container, greeter, clock, mailer }: any) {
    this.container = container
    this.greeter = greeter
    this.clock = clock
    this.mailer = mailer
  }

  handle (): any {
    return jsonHttpResponse({
      greeter: {
        byAlias: this.greeter.greet(),
        byPrefixedAlias: this.container.make('service:greeter').greet(),
        byClass: this.container.resolve(Greeter).greet()
      },
      clock: {
        byAlias: this.clock.now(),
        byPrefixedAlias: this.container.make('service:clock').now(),
        byClass: this.container.resolve(Clock).now()
      },
      mailer: {
        byAlias: this.mailer.send(),
        byPrefixedAlias: this.container.make('service:mailer').send()
      }
    }, 200)
  }
}

const modules = [Application, Greeter, clockService, mailerService] as any[]

const answers = async (bindings?: Record<string, unknown>): Promise<any> => {
  const app = await createTestApp({ modules, bindings: bindings as any, envFile: false })
  return (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))).json()
}

describe('createTestApp({ bindings }) and a service registered with an alias', () => {
  it('answers with the real services when nothing is substituted', async () => {
    expect(await answers()).toEqual({
      greeter: { byAlias: 'the real greeter', byPrefixedAlias: 'the real greeter', byClass: 'the real greeter' },
      clock: { byAlias: 'the real clock', byPrefixedAlias: 'the real clock', byClass: 'the real clock' },
      mailer: { byAlias: 'the real mailer', byPrefixedAlias: 'the real mailer' }
    })
  })

  it.each(['greeter', 'service:greeter'])(
    'replaces a decorated class by its alias "%s", whether the code asks for the alias, the prefixed alias or the class',
    async (name) => {
      const body = await answers({ [name]: { greet: () => 'a fake greeter' } })

      expect(body.greeter).toEqual({ byAlias: 'a fake greeter', byPrefixedAlias: 'a fake greeter', byClass: 'a fake greeter' })
      expect(body.clock.byAlias).toBe('the real clock')
      expect(body.mailer.byAlias).toBe('the real mailer')
    }
  )

  it.each(['clock', 'service:clock'])(
    'replaces a class registered with defineService by its alias "%s", whichever way the code asks for it',
    async (name) => {
      const body = await answers({ [name]: { now: () => 'a fake clock' } })

      expect(body.clock).toEqual({ byAlias: 'a fake clock', byPrefixedAlias: 'a fake clock', byClass: 'a fake clock' })
      expect(body.greeter.byAlias).toBe('the real greeter')
    }
  )

  it.each(['mailer', 'service:mailer'])(
    'replaces a factory service by its alias "%s", whichever alias the code asks for',
    async (name) => {
      const body = await answers({ [name]: { send: () => 'a fake mailer' } })

      expect(body.mailer).toEqual({ byAlias: 'a fake mailer', byPrefixedAlias: 'a fake mailer' })
      expect(body.greeter.byAlias).toBe('the real greeter')
    }
  )

  it('replaces several aliased services at once', async () => {
    const body = await answers({
      'service:greeter': { greet: () => 'a fake greeter' },
      clock: { now: () => 'a fake clock' },
      'service:mailer': { send: () => 'a fake mailer' }
    })

    expect(body).toEqual({
      greeter: { byAlias: 'a fake greeter', byPrefixedAlias: 'a fake greeter', byClass: 'a fake greeter' },
      clock: { byAlias: 'a fake clock', byPrefixedAlias: 'a fake clock', byClass: 'a fake clock' },
      mailer: { byAlias: 'a fake mailer', byPrefixedAlias: 'a fake mailer' }
    })
  })

  it('does not leak a substitution into the next application booted from the same modules', async () => {
    await answers({ greeter: { greet: () => 'a fake greeter' } })

    expect((await answers()).greeter.byAlias).toBe('the real greeter')
  })
})

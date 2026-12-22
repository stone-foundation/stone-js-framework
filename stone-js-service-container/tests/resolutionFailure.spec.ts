import { Container } from '../src/Container'
import { ContainerError } from '../src/errors/ContainerError'

/** A service whose constructor asks for a key nobody registered, which is how a forgotten binding looks. */
class PushNotifier {
  readonly client: unknown

  constructor ({ apnsClient }: { apnsClient: unknown }) {
    this.client = apnsClient
  }
}

/** A service built on the one above, so the failure crosses one level of dependency. */
class OrderService {
  readonly notifier: unknown

  constructor ({ pushNotifier }: { pushNotifier: unknown }) {
    this.notifier = pushNotifier
  }
}

const failureOf = (container: Container, key: string): ContainerError => {
  try {
    container.make(key)
  } catch (error) {
    return error as ContainerError
  }
  throw new Error('The resolution was expected to fail.')
}

describe('a service that cannot be built', () => {
  const containerWithAForgottenBinding = (): Container => {
    const container = Container.create()
    container.autoBinding('pushNotifier', PushNotifier)
    container.autoBinding('orderService', OrderService)
    return container
  }

  it('keeps the error it failed with as its cause', () => {
    // The container re-wrapped the failure with the original message only: the original error, its
    // class and its stack, were gone, and a failure of the constructor itself (not of a missing key)
    // reached the application as one more "Failed to resolve binding" with nothing to follow.
    const error = failureOf(containerWithAForgottenBinding(), 'pushNotifier')

    expect(error.cause).toBeInstanceOf(Error)
  })

  it('names the service whose constructor asked for the key that is not there', () => {
    // The message named the key (`apnsClient`) and never the class that asked for it, so a missing
    // registration surfaced as a 500 on every route of a service and was found by reading the code.
    const error = failureOf(containerWithAForgottenBinding(), 'orderService')

    expect(error.message).toContain('PushNotifier')
  })

  it('keeps the whole chain, so the first error is still reachable from the last', () => {
    // Two services deep: the error the application catches wraps the one of `pushNotifier`, which
    // wraps the failure to find `apnsClient`. Each is one `cause` away from the next.
    const error = failureOf(containerWithAForgottenBinding(), 'orderService')

    const chain: unknown[] = []
    for (let next: unknown = error; next instanceof Error; next = next.cause) { chain.push(next) }

    expect(chain.map((link) => (link as Error).name)).toEqual(['ContainerError', 'ContainerError', 'ContainerError'])
    expect((chain.at(-1) as Error).message).toContain('apnsClient')
  })

  it('names every service on the way down, and the key nobody registered', () => {
    const error = failureOf(containerWithAForgottenBinding(), 'orderService')

    expect(error.message).toMatch(/OrderService.*PushNotifier.*apnsClient/)
  })

  it('keeps the class and the message of a constructor that throws, not only a missing key', () => {
    class ConnectionRefused extends Error {}
    class Mailer {
      constructor () { throw new ConnectionRefused('smtp.example.test refused the connection') }
    }
    const container = Container.create()
    container.autoBinding('mailer', Mailer)

    const error = failureOf(container, 'mailer')

    expect(error.cause).toBeInstanceOf(ConnectionRefused)
    expect(error.message).toContain('Mailer')
    expect(error.message).toContain('smtp.example.test refused the connection')
  })

  it('does the same for a service that is built each time it is asked for', () => {
    const container = Container.create()
    container.autoBinding('pushNotifier', PushNotifier, false)

    const error = failureOf(container, 'pushNotifier')

    expect(error.cause).toBeInstanceOf(Error)
    expect(error.message).toContain('PushNotifier')
  })

  it('names the key when what is built is a factory, not a class', () => {
    const container = Container.create()
    container.singleton('clock', () => { throw new Error('no time source') })

    const error = failureOf(container, 'clock')

    expect(error.message).toContain('clock')
    expect(error.message).toContain('no time source')
  })

  it('says what was thrown when it is not an error, instead of "undefined"', () => {
    const container = Container.create()
    container.singleton('legacy', () => { throw 'a string, thrown' }) // eslint-disable-line @typescript-eslint/only-throw-error

    const error = failureOf(container, 'legacy')

    expect(error.message).toContain('a string, thrown')
    expect(error.cause).toBe('a string, thrown')
  })

  it('still resolves what was bound, and a service that was built once is not built again', () => {
    const container = Container.create()
    container.autoBinding('apnsClient', class ApnsClient {})
    container.autoBinding('pushNotifier', PushNotifier)

    expect(container.make<PushNotifier>('pushNotifier')).toBe(container.make('pushNotifier'))
  })
})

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
})

import { Container } from '@stone-js/service-container'
import { containerOf } from '../src/container'

describe('containerOf, as modules reach it through the core', () => {
  it('is the container of the service, so a decorator reads the services of its own event', () => {
    class Reports {
      constructor (readonly container: unknown) {}
      whoAmI (): unknown { return containerOf(this)?.make('event') }
    }

    const first = Container.create().instance('event', 'first event')
    const second = Container.create().instance('event', 'second event')
    first.autoBinding(Reports)
    second.autoBinding(Reports)

    expect(first.make<Reports>(Reports).whoAmI()).toBe('first event')
    expect(second.make<Reports>(Reports).whoAmI()).toBe('second event')
  })
})

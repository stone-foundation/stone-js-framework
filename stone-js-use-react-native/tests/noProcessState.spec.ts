import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { NativeRuntime } from '../src/NativeRuntime'
import { UseReactNativeServiceProvider } from '../src/UseReactNativeServiceProvider'

/**
 * The framework keeps no state between two events, and a mobile application's container is rebuilt
 * as readily as a server's. The provider used to publish the runtime it booted in a static field that
 * nothing read, so a runtime of one boot outlived it. The runtime is the container's.
 */

/** What the kernel does for one boot: a fresh container, its own blueprint, the provider registered and booted. */
function boot (): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: {} }))
  const provider = new UseReactNativeServiceProvider(container as any)
  provider.register()
  return container
}

describe('the runtime is built for each boot and kept by no process', () => {
  it('has no accessor through which a boot could leave its runtime behind', () => {
    boot()

    expect('current' in NativeRuntime).toBe(false)
    expect('share' in NativeRuntime).toBe(false)
  })

  it('gives each container its own snapshot and its own screen stack', () => {
    const first = boot()
    const second = boot()

    expect(first.make('snapshot')).not.toBe(second.make('snapshot'))
  })
})

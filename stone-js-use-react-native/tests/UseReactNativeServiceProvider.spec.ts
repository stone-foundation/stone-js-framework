import { Config } from '@stone-js/config'
import { STONE_SCREEN_STACK } from '../src/constants'
import { ScreenStack } from '../src/ScreenStack'
import { NativeRuntime } from '../src/NativeRuntime'
import { UseReactNativeServiceProvider } from '../src/UseReactNativeServiceProvider'

/** A container double that records what was registered, and answers `make` for what it is given. */
const makeContainer = (blueprintValues: Record<string, unknown> = {}, runtime?: NativeRuntime): any => {
  const instances = new Map<unknown, unknown>()
  const singletons = new Map<string, () => unknown>()
  const blueprint = { get: vi.fn((key: string) => blueprintValues[key]) }

  return {
    instances,
    singletons,
    make: vi.fn((key: unknown) => (key === 'blueprint' ? blueprint : runtime)),
    instanceIf: vi.fn((key: unknown, value: unknown) => { if (!instances.has(key)) { instances.set(key, value) } }),
    singletonIf: vi.fn((key: string, factory: () => unknown) => { if (!singletons.has(key)) { singletons.set(key, factory) } })
  }
}

describe('UseReactNativeServiceProvider', () => {
  it('shares the stack the build phase created, under both of its names', () => {
    const stack = ScreenStack.create()
    const container = makeContainer({ [`stone.useReactNative.${STONE_SCREEN_STACK}`]: stack })

    new UseReactNativeServiceProvider(container).register()

    expect(container.instances.get(STONE_SCREEN_STACK)).toBe(stack)
    expect(container.instances.get(ScreenStack)).toBe(stack)
  })

  it('creates a stack when the build phase left none, and shares that one both ways', () => {
    const container = makeContainer()

    new UseReactNativeServiceProvider(container).register()

    const stack = container.instances.get(ScreenStack)
    expect(stack).toBeInstanceOf(ScreenStack)
    expect(container.instances.get(STONE_SCREEN_STACK)).toBe(stack)
  })

  it('registers an empty snapshot for the first render to carry over from', () => {
    const container = makeContainer()

    new UseReactNativeServiceProvider(container).register()

    expect(container.singletons.get('snapshot')?.()).toBeInstanceOf(Config)
  })

  it('keeps no runtime of its own, for the next event to find', () => {
    // The runtime belongs to the container that booted it, which is where a screen asks for it
    // (`useRuntime`). Nothing is shared process-wide.
    expect('current' in NativeRuntime).toBe(false)
    expect('share' in NativeRuntime).toBe(false)
  })
})

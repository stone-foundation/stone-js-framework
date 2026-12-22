import { getBlueprint } from '@stone-js/core'
import { REACT_NATIVE_PLATFORM } from '../../src/constants'
import { ReactNative } from '../../src/decorators/ReactNative'
import { reactNativeAdapterBlueprint } from '../../src/options/ReactNativeAdapterBlueprint'

describe('@ReactNative', () => {
  it('declares the native adapter on the decorated application', () => {
    @ReactNative()
    class App {}

    const adapter: any = (getBlueprint(App as any) as any).stone.adapters[0]

    expect(adapter.platform).toBe(REACT_NATIVE_PLATFORM)
    expect(adapter.resolver).toBe(reactNativeAdapterBlueprint.stone.adapters[0].resolver)
    expect(adapter.default).toBe(false)
  })

  it('merges the options the application passes into the adapter it declares', () => {
    @ReactNative({ default: true, current: true })
    class App {}

    const adapter: any = (getBlueprint(App as any) as any).stone.adapters[0]

    expect(adapter).toMatchObject({ platform: REACT_NATIVE_PLATFORM, default: true, current: true })
  })

  it('never leaks one application\'s options into the shared default or into another application', () => {
    @ReactNative({ default: true })
    class First {}

    @ReactNative()
    class Second {}

    const second: any = (getBlueprint(Second as any) as any).stone.adapters[0]

    expect(getBlueprint(First as any)).toBeDefined()
    expect(second.default).toBe(false)
    expect(reactNativeAdapterBlueprint.stone.adapters[0].default).toBe(false)
  })
})

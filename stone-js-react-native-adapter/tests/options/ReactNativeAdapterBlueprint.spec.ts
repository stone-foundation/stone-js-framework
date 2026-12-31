import { BrowserRequestAliasHook } from '@stone-js/browser-core'
import { reactNativeAdapterBlueprint } from '../../src/options/ReactNativeAdapterBlueprint'

describe('reactNativeAdapterBlueprint', () => {
  it('names the incoming event `request`, since the kernel only knows it as `event`', () => {
    expect(reactNativeAdapterBlueprint.stone.lifecycleHooks?.onEvent).toEqual([BrowserRequestAliasHook])
  })
})

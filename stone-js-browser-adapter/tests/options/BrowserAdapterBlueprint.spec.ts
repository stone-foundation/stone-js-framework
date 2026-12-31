import { BrowserRequestAliasHook } from '@stone-js/browser-core'
import { browserAdapterBlueprint } from '../../src/options/BrowserAdapterBlueprint'

describe('browserAdapterBlueprint', () => {
  it('names the incoming event `request`, since the kernel only knows it as `event`', () => {
    expect(browserAdapterBlueprint.stone.lifecycleHooks?.onEvent).toEqual([BrowserRequestAliasHook])
  })
})

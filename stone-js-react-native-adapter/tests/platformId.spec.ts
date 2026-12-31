import { Config } from '@stone-js/config'
import { IBlueprint } from '@stone-js/core'
import { REACT_NATIVE_PLATFORM } from '../src/constants'
import { NavigationSource } from '../src/NavigationSource'
import { SetNativeNavigationMiddleware } from '../src/middleware/BlueprintMiddleware'

/**
 * The platform id is the value of `stone.adapter.platform`, what `createTestApp({ platform })`
 * receives and what a middleware compares against. Every other platform id is one word or
 * snake_case (`node_http`, `aws_lambda_http`, `node_console`, `browser`...): this one is too.
 */
const platformOf = (platform: string): IBlueprint => {
  const blueprint = Config.create() as unknown as IBlueprint
  blueprint.set('stone.adapter.platform', platform)
  return blueprint
}

const boot = async (blueprint: IBlueprint): Promise<boolean> => {
  await SetNativeNavigationMiddleware({ blueprint } as any, async (context: any) => context.blueprint)
  return blueprint.get('stone.reactNative.navigationSource') instanceof NavigationSource
}

describe('the React Native platform id', () => {
  it('is snake_case, like every other platform id', () => {
    expect(REACT_NATIVE_PLATFORM).toBe('react_native')
  })

  it('activates the native adapter when `stone.adapter.platform` holds that id', async () => {
    expect(await boot(platformOf('react_native'))).toBe(true)
  })

  it('does not answer to the kebab-case spelling the id used to have', async () => {
    expect(await boot(platformOf('react-native'))).toBe(false)
  })
})

import { Config } from '@stone-js/config'
import { IBlueprint, IntegrationError } from '@stone-js/core'
import { ReactNativeAdapter } from '../src/ReactNativeAdapter'
import { reactNativeAdapterResolver } from '../src/resolvers'
import { ReactNativeAdapterError } from '../src/errors/ReactNativeAdapterError'

describe('reactNativeAdapterResolver', () => {
  it('builds the React Native adapter from the blueprint', () => {
    const blueprint = Config.create() as unknown as IBlueprint

    expect(reactNativeAdapterResolver(blueprint)).toBeInstanceOf(ReactNativeAdapter)
  })
})

describe('ReactNativeAdapterError', () => {
  it('is an integration error that names itself and keeps its cause', () => {
    const cause = new Error('linking is missing')
    const error = new ReactNativeAdapterError('could not start', { cause })

    expect(error).toBeInstanceOf(IntegrationError)
    expect(error.name).toBe('ReactNativeAdapterError')
    expect(error.message).toBe('could not start')
    expect(error.cause).toBe(cause)
  })
})

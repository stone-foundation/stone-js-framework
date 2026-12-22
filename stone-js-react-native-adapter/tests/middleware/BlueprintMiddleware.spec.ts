import { Config } from '@stone-js/config'
import { IBlueprint } from '@stone-js/core'
import { REACT_NATIVE_PLATFORM } from '../../src/constants'
import { NavigationSource } from '../../src/NavigationSource'
import { OutgoingBrowserResponse } from '@stone-js/browser-core'
import { metaAdapterBlueprintMiddleware, SetNativeNavigationMiddleware, SetNativeResponseResolverMiddleware } from '../../src/middleware/BlueprintMiddleware'

const blueprintFor = (platform: string, values: Record<string, unknown> = {}): IBlueprint => {
  const blueprint = Config.create() as unknown as IBlueprint
  blueprint.set('stone.adapter.platform', platform)
  Object.entries(values).forEach(([key, value]) => blueprint.set(key, value))
  return blueprint
}

const run = async (middleware: typeof SetNativeNavigationMiddleware, blueprint: IBlueprint): Promise<void> => {
  await middleware({ blueprint } as any, async (context: any) => context.blueprint)
}

describe('SetNativeNavigationMiddleware', () => {
  it('gives the application one navigation source and routes the router through it', async () => {
    const blueprint = blueprintFor(REACT_NATIVE_PLATFORM, { 'stone.reactNative.baseUrl': 'myapp://home' })

    await run(SetNativeNavigationMiddleware, blueprint)

    const source = blueprint.get<NavigationSource>('stone.reactNative.navigationSource')!
    expect(source).toBeInstanceOf(NavigationSource)

    // The router's navigator pushes into the very source the adapter listens to, and `replace` rides
    // along in the metadata.
    const received: Array<{ url: string, metadata: unknown }> = []
    source.subscribe((intent) => { received.push({ url: intent.url, metadata: intent.metadata }) })
    blueprint.get<(context: any) => void>('stone.router.navigator')!({ path: '/profile', replace: true, options: { name: 'profile' } })

    expect(received).toEqual([{ url: '/profile', metadata: { name: 'profile', replace: true } }])
    expect(source.resolveUrl('/profile').href).toBe('myapp://home/profile')
  })

  it('respects a source the application configured, and a navigator it set for itself', async () => {
    const source = NavigationSource.create({ baseUrl: 'custom://app' })
    const navigator = vi.fn()
    const blueprint = blueprintFor(REACT_NATIVE_PLATFORM, {
      'stone.reactNative.navigationSource': source,
      'stone.router.navigator': navigator
    })

    await run(SetNativeNavigationMiddleware, blueprint)

    expect(blueprint.get('stone.reactNative.navigationSource')).toBe(source)
    expect(blueprint.get('stone.router.navigator')).toBe(navigator)
  })

  it('leaves every other platform alone', async () => {
    const blueprint = blueprintFor('browser')

    await run(SetNativeNavigationMiddleware, blueprint)

    expect(blueprint.has('stone.reactNative.navigationSource')).toBe(false)
    expect(blueprint.has('stone.router.navigator')).toBe(false)
  })
})

describe('SetNativeResponseResolverMiddleware', () => {
  it('resolves the kernel\'s responses into browser responses, which a page already returns', async () => {
    const blueprint = blueprintFor(REACT_NATIVE_PLATFORM)

    await run(SetNativeResponseResolverMiddleware, blueprint)

    const resolver = blueprint.get<(options: unknown) => OutgoingBrowserResponse>('stone.kernel.responseResolver')!
    const response = resolver({ statusCode: 200, content: 'home' })
    expect(response).toBeInstanceOf(OutgoingBrowserResponse)
    expect(response.content).toBe('home')
  })

  it('leaves every other platform alone', async () => {
    const blueprint = blueprintFor('node_http')

    await run(SetNativeResponseResolverMiddleware, blueprint)

    expect(blueprint.has('stone.kernel.responseResolver')).toBe(false)
  })
})

describe('the adapter\'s build-phase middleware', () => {
  it('builds the navigation source before the response resolver, with room between them', () => {
    const [navigation, resolver] = metaAdapterBlueprintMiddleware

    expect(navigation.module).toBe(SetNativeNavigationMiddleware)
    expect(resolver.module).toBe(SetNativeResponseResolverMiddleware)
    expect((resolver.priority as number) - (navigation.priority as number)).toBeGreaterThan(1)
  })
})

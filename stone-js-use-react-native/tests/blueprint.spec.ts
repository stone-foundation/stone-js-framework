import { getBlueprint, hasBlueprint } from '@stone-js/core'
import { REACT_NATIVE_PLATFORM } from '@stone-js/react-native-adapter'
import { UseReactNative } from '../src/decorators/UseReactNative'
import { ScreenStack } from '../src/ScreenStack'
import { getCurrentScreenStack } from '../src/currentStack'
import { SetNativeRendererMiddleware, SetScreenStackMiddleware } from '../src/middleware/BlueprintMiddleware'
import { defineStoneReactNativeApp } from '../src/blueprint/BlueprintUtils'
import { useReactNativeBlueprint } from '../src/options/UseReactNativeBlueprint'

describe('Enabling the renderer', () => {
  it('is enabled by its decorator', () => {
    @UseReactNative()
    class Application {}

    expect(hasBlueprint(Application)).toBe(true)
    expect(getBlueprint<any>(Application, {}).stone.useReactNative).toBeTruthy()
  })

  it('merges the options it was given', () => {
    const stack = ScreenStack.create()

    @UseReactNative({ screenStack: stack })
    class Application {}

    expect(getBlueprint<any>(Application, {}).stone.useReactNative.screenStack).toBe(stack)
  })

  it('never mutates the shared blueprint when decorating', () => {
    // Two applications in one process (a test suite, a monorepo build) must not leak options
    // into each other through the module-level default.
    @UseReactNative({ screenStack: ScreenStack.create() })
    class First {}

    @UseReactNative()
    class Second {}

    expect(useReactNativeBlueprint.stone.useReactNative).toEqual({})
    expect(getBlueprint<any>(Second, {}).stone.useReactNative.screenStack).toBeUndefined()
    expect(getBlueprint<any>(First, {}).stone.useReactNative.screenStack).toBeTruthy()
  })

  it('is enabled imperatively, with the same result', () => {
    const blueprint: any = defineStoneReactNativeApp({ name: 'my-app' })

    expect(blueprint.stone.name).toBe('my-app')
    expect(blueprint.stone.providers?.length).toBeGreaterThan(0)
    expect(blueprint.stone.services?.length).toBeGreaterThan(0)
  })

  it('takes an entry screen imperatively', () => {
    const Screen = (): any => ({ render: () => 'Home' })

    const blueprint: any = defineStoneReactNativeApp(Screen, { name: 'my-app' })

    expect(blueprint.stone.useReact.componentEventHandler.module).toBe(Screen)
    expect(blueprint.stone.useReact.componentEventHandler.isFactory).toBe(true)
  })

  it('takes a class entry screen imperatively', () => {
    class Screen { render (): string { return 'Home' } }

    const blueprint: any = defineStoneReactNativeApp(Screen as any, { name: 'my-app', isClass: true })

    expect(blueprint.stone.useReact.componentEventHandler.isClass).toBe(true)
    expect(blueprint.stone.useReact.componentEventHandler.isFactory).toBe(false)
  })

  it('merges the blueprints it was handed, such as the adapter\'s', () => {
    const blueprint: any = defineStoneReactNativeApp({ name: 'my-app' }, [{ stone: { marker: true } } as any])

    expect(blueprint.stone.marker).toBe(true)
  })

  it('takes an entry screen alone, with no options and no blueprints', () => {
    const Screen = (): any => ({ render: () => 'Home' })

    const blueprint: any = defineStoneReactNativeApp(Screen)

    expect(blueprint.stone.useReact.componentEventHandler.module).toBe(Screen)
  })

  it('takes options that are not followed by a list of blueprints', () => {
    const blueprint: any = defineStoneReactNativeApp({ name: 'my-app' }, undefined)

    expect(blueprint.stone.name).toBe('my-app')
  })

  it('takes an entry screen, options and blueprints together', () => {
    const Screen = (): any => ({ render: () => 'Home' })

    const blueprint: any = defineStoneReactNativeApp(Screen, { name: 'my-app' }, [{ stone: { marker: true } } as any])

    expect(blueprint.stone.marker).toBe(true)
    expect(blueprint.stone.useReact.componentEventHandler.module).toBe(Screen)
  })
})

describe('SetScreenStackMiddleware, and what the root can reach', () => {
  it('keeps the stack the application supplied rather than replacing it', async () => {
    const supplied = ScreenStack.create()
    const blueprint: any = { get: vi.fn(() => supplied), set: vi.fn() }

    await SetScreenStackMiddleware({ blueprint } as any, async () => blueprint)

    expect(blueprint.set).not.toHaveBeenCalled()
    expect(getCurrentScreenStack()).toBe(supplied)
  })

  it('publishes the stack it decided on, so a component outside every event finds it', async () => {
    // The root component has no container. Publishing here, where the one stack is chosen, is what
    // makes `registerRootComponent(App)` work at all.
    const blueprint: any = { get: vi.fn(() => undefined), set: vi.fn() }

    await SetScreenStackMiddleware({ blueprint } as any, async () => blueprint)

    expect(blueprint.set).toHaveBeenCalledWith('stone.useReactNative.screenStack', expect.any(ScreenStack))
    // And the same object is reachable without a container, which is the whole point.
    expect(getCurrentScreenStack()).toBe(blueprint.set.mock.calls[0][1])
  })
})

describe('SetNativeRendererMiddleware', () => {
  const run = async (platform: string): Promise<any> => {
    const blueprint: any = { get: vi.fn(() => platform), add: vi.fn() }
    await SetNativeRendererMiddleware({ blueprint } as any, async () => blueprint)
    return blueprint
  }

  it('registers the response middleware and the page hook on a phone', async () => {
    const blueprint = await run(REACT_NATIVE_PLATFORM)

    expect(blueprint.add).toHaveBeenCalledWith('stone.adapter.middleware', [expect.objectContaining({ isClass: true })])
    expect(blueprint.add).toHaveBeenCalledWith('stone.lifecycleHooks.onPreparingResponse', [expect.any(Function)])
  })

  it('registers nothing for an application running on another adapter, so it only pays for the one it runs', async () => {
    const blueprint = await run('node_http')

    expect(blueprint.add).not.toHaveBeenCalled()
  })
})

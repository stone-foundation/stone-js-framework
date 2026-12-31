import React from 'react'
import { render } from '@testing-library/react'
import { ScreenStack } from '../src/ScreenStack'

/**
 * The native navigator, mounted at the root, from the bundle that is published.
 *
 * `StoneNativeStack` lives in its own bundle, `dist/navigation.js`, so that the navigator's native
 * dependencies stay optional. A bundle is a copy: everything the navigator imports from the rest of
 * the package is compiled into it a second time, state included. The build phase publishes the stack
 * in the renderer's copy of `currentStack`, and the navigator, mounted at the root where there is no
 * event and so no container, can only read it from there. Until the two copies agreed on where the
 * stack is, the recommended root navigator threw "No screen stack yet" after the build had published
 * one.
 *
 * Every other suite in this package loads the source once, as one module graph, and could not see
 * that. Loading the module twice, with the registry reset in between, is what two bundles are.
 */
const registered: Array<{ name: string, options: any }> = []

// Only the container is replaced: the rest of the module is the package's stub, which is what the
// navigator finds when it reaches for another export (the container reference it navigates by).
vi.mock('@react-navigation/native', async (importOriginal) => ({
  ...await importOriginal<object>(),
  NavigationContainer: ({ children }: any) => children
}))

vi.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({ children }: any) => children,
    Screen: ({ name, options }: any) => {
      registered.push({ name, options })
      return null
    }
  })
}))

describe('the stack the build published, as another bundle sees it', () => {
  beforeEach(() => { registered.length = 0 })

  it('is the same stack in every copy of the module', async () => {
    const renderer = await import('../src/currentStack')
    vi.resetModules()
    const navigator = await import('../src/currentStack')
    const stack = ScreenStack.create()

    renderer.setCurrentScreenStack(stack)

    expect(navigator).not.toBe(renderer)
    expect(navigator.getCurrentScreenStack()).toBe(stack)
  })

  it('stays undefined for every copy until the build publishes one', async () => {
    const renderer = await import('../src/currentStack')
    renderer.setCurrentScreenStack(undefined as any)
    vi.resetModules()
    const navigator = await import('../src/currentStack')

    expect(navigator.getCurrentScreenStack()).toBeUndefined()
  })

  it('lets the navigator at the root display what the build published, with no context above it', async () => {
    const renderer = await import('../src/currentStack')
    const stack = ScreenStack.create()
    stack.navigate({ path: '/', element: <span>home</span>, title: 'Home' })
    renderer.setCurrentScreenStack(stack)
    vi.resetModules()
    const { StoneNativeStack } = await import('../src/navigation/StoneNativeStack')

    expect(() => render(<StoneNativeStack />)).not.toThrow()
    expect(registered).toHaveLength(1)
    expect(registered[0].options.title).toBe('Home')
  })
})

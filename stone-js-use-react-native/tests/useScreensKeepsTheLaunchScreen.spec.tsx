import React, { useLayoutEffect } from 'react'
import { render } from '@testing-library/react'
import { useScreens } from '../src/hooks'
import { ScreenStack } from '../src/ScreenStack'
import { StoneContext, StoneContextType } from '@stone-js/use-react-core'

/**
 * The launch screen, when it lands between the first render and the subscription.
 *
 * `registerRootComponent` mounts the root while the adapter is still resolving the launch intent,
 * and which of the two finishes first is the platform's to decide. A hook that reads the stack when
 * it renders and subscribes in an effect leaves a window between the two, and a screen pushed in
 * that window is never told to the component: the stack has it, the component shows nothing, and
 * nothing is ever pushed again to wake it up. On a device that is a splash screen that never ends.
 *
 * The window is made deterministic here: a layout effect runs after the commit and before the passive
 * effect where `useScreens` subscribes, so a push from there lands exactly inside it.
 */
const pushesWhenCommitted = (stack: ScreenStack, path: string): (() => null) => {
  return function LaunchIntent (): null {
    useLayoutEffect(() => { stack.navigate({ path, element: <span>{path}</span> }) }, [])
    return null
  }
}

const withContext = (stack: ScreenStack): StoneContextType => ({
  data: {},
  event: { fingerprint: () => 'fp' } as any,
  container: { make: (key: string) => (key === 'screenStack' ? stack : undefined) } as any
})

describe('the screens a component is told about', () => {
  it('include one pushed between its first render and its subscription', () => {
    const stack = ScreenStack.create()
    const LaunchIntent = pushesWhenCommitted(stack, '/')
    const Probe = (): React.ReactElement => <>{useScreens().map((screen) => screen.path).join(',')}</>

    const { container } = render(
      <StoneContext.Provider value={withContext(stack)}><LaunchIntent /><Probe /></StoneContext.Provider>
    )

    expect(stack.size()).toBe(1)
    expect(container.textContent).toBe('/')
  })

  it('include it in the built `/navigation` subpath too, which carries its own copy of the hook', async () => {
    // `dist/navigation.js` is a separate bundle: it redeclares `useScreens` instead of importing it, so
    // a correction made in `src/hooks.ts` alone leaves `StoneNativeStack` with the old behaviour.
    vi.doMock('@react-navigation/native', () => ({ NavigationContainer: ({ children }: any) => children }))
    vi.doMock('@react-navigation/native-stack', () => ({
      createNativeStackNavigator: () => ({ Navigator: ({ children }: any) => children, Screen: () => null })
    }))
    const { StoneNativeStack } = await import('../dist/navigation.js') as unknown as {
      StoneNativeStack: (props: { fallback?: React.ReactNode }) => React.ReactElement | null
    }
    const stack = ScreenStack.create()
    const LaunchIntent = pushesWhenCommitted(stack, '/')

    const { container } = render(
      <StoneContext.Provider value={withContext(stack)}>
        <LaunchIntent />
        <StoneNativeStack fallback={<span>splash</span>} />
      </StoneContext.Provider>
    )

    expect(stack.size()).toBe(1)
    expect(container.textContent).not.toBe('splash')
  })
})

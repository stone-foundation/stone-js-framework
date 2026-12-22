import React, { useLayoutEffect } from 'react'
import { act, render } from '@testing-library/react'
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

  it('keep following the stack after the one pushed in that window', () => {
    const stack = ScreenStack.create()
    const LaunchIntent = pushesWhenCommitted(stack, '/')
    const Probe = (): React.ReactElement => <>{useScreens().map((screen) => screen.path).join(',')}</>

    const { container } = render(
      <StoneContext.Provider value={withContext(stack)}><LaunchIntent /><Probe /></StoneContext.Provider>
    )
    act(() => { stack.navigate({ path: '/tasks', element: <span>tasks</span> }) })

    expect(container.textContent).toBe('/,/tasks')
  })

  it('do not render again when nothing was pushed in that window', () => {
    const stack = ScreenStack.create()
    stack.navigate({ path: '/', element: <span>home</span> })
    let renders = 0
    const Probe = (): React.ReactElement => {
      renders++
      return <>{useScreens().map((screen) => screen.path).join(',')}</>
    }

    const { container } = render(<StoneContext.Provider value={withContext(stack)}><Probe /></StoneContext.Provider>)

    expect(container.textContent).toBe('/')
    expect(renders).toBe(1)
  })

  it('follow another stack when the component is given one', () => {
    const first = ScreenStack.create()
    const second = ScreenStack.create()
    first.navigate({ path: '/first', element: null })
    second.navigate({ path: '/second', element: null })
    const Probe = (): React.ReactElement => <>{useScreens().map((screen) => screen.path).join(',')}</>

    const { container, rerender } = render(<StoneContext.Provider value={withContext(first)}><Probe /></StoneContext.Provider>)
    expect(container.textContent).toBe('/first')

    rerender(<StoneContext.Provider value={withContext(second)}><Probe /></StoneContext.Provider>)

    expect(container.textContent).toBe('/second')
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

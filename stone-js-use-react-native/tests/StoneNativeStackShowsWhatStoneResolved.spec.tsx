import React, { forwardRef, useImperativeHandle, useReducer, useRef } from 'react'
import { act, render } from '@testing-library/react'
import { ScreenStack } from '../src/ScreenStack'
import { StoneContext } from '@stone-js/use-react-core'

/**
 * `StoneNativeStack`, in front of a navigator that keeps the state React Navigation keeps.
 *
 * `<Stack.Screen>` elements **declare** which screens exist. They do not make any of them the one on
 * display: the navigator's own state does, and that state moves when an action is dispatched
 * (`navigate`, `pop`), never when the list of declared screens grows. This is the rule of
 * `@react-navigation/routers` `StackRouter`, which a native stack is driven by:
 *
 * - `getStateForRouteNamesChange`: a route whose screen is no longer declared leaves the state, a
 *   declared screen that was not in the state does not enter it, and the state starts from the first
 *   declared screen when it is left with none;
 * - `NAVIGATE`: to the focused route's name it stays, with `pop: true` to a name already in the state it
 *   goes back to it, and to any other declared name it pushes.
 *
 * The same scenarios were run against the real `@react-navigation/core` and `StackRouter` (7.25) with
 * only the native view replaced by "render the focused route": every one of them gives the same answer
 * as the stand-in below, which is how the stand-in earns its place. It is not a dependency of this
 * package (see `types/react-navigation.d.ts`), so the committed suite cannot import it.
 *
 * What is faked here is that navigator and nothing else: the real one needs `react-native`, and its
 * native view is not what is under test. `StoneNativeStack` is the real component, over the real hooks
 * and the real stack, and every assertion is about what the user would see and what the navigator
 * holds, never about a call. The `any`s are at the edge of the stand-ins (the props they receive, the
 * context value) and nowhere else.
 */
const navigator = {
  routes: [] as string[],
  // Whether the container can be navigated yet, and the `onReady` it was given.
  ready: true,
  onReady: undefined as undefined | (() => void),
  // The user's gesture: the navigator removes the top route by itself, after telling the screen.
  swipeBack: (): void => undefined,
  navigate: (name: string, options?: { pop?: boolean }): void => { void name; void options }
}

vi.mock('@react-navigation/native', () => {
  const handle = {
    isReady: () => navigator.ready,
    navigate: (name: string, _params?: unknown, options?: { pop?: boolean }) => { navigator.navigate(name, options) }
  }
  const NavigationContainer = forwardRef(({ children, onReady }: any, ref: any) => {
    navigator.onReady = onReady
    useImperativeHandle(ref, () => handle)
    return children
  })
  return { NavigationContainer, useNavigationContainerRef: () => useRef(handle).current }
})

vi.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Screen: () => null,
    Navigator: ({ children }: any) => {
      const screens = React.Children.toArray(children) as Array<React.ReactElement<any>>
      const names = screens.map((screen) => screen.props.name as string)
      const [, render] = useReducer((count: number) => count + 1, 0)
      const declared = useRef<Array<React.ReactElement<any>>>([])
      declared.current = screens

      // StackRouter.getStateForRouteNamesChange.
      navigator.routes = navigator.routes.filter((name) => names.includes(name))
      if (navigator.routes.length === 0) { navigator.routes = [names[0]] }

      // The only other way the state moves: an action.
      navigator.navigate = (name, options) => {
        const current = navigator.routes[navigator.routes.length - 1]
        if (!names.includes(name) || name === current) { return }
        navigator.routes = options?.pop === true && navigator.routes.includes(name)
          ? navigator.routes.slice(0, navigator.routes.lastIndexOf(name) + 1)
          : [...navigator.routes, name]
        render()
      }
      navigator.swipeBack = () => {
        const departing = declared.current.find((screen) => screen.props.name === navigator.routes[navigator.routes.length - 1])
        departing?.props.listeners?.beforeRemove?.()
        navigator.routes = navigator.routes.slice(0, -1)
        render()
      }

      const focused = screens.find((screen) => screen.props.name === navigator.routes[navigator.routes.length - 1])
      return focused?.props.children()
    }
  })
}))

const { StoneNativeStack } = await import('../src/navigation/StoneNativeStack')

const harness = (): { stack: ScreenStack, shown: () => string | null } => {
  const stack = ScreenStack.create()
  const context: any = {
    data: {},
    event: { fingerprint: () => 'fp' },
    container: { make: (key: string) => (key === 'screenStack' ? stack : undefined) }
  }
  stack.navigate({ path: '/', element: <span>home</span> })

  const { container } = render(<StoneContext.Provider value={context}><StoneNativeStack /></StoneContext.Provider>)

  return { stack, shown: () => container.textContent }
}

const page = (path: string): { path: string, element: React.ReactElement } => ({ path, element: <span>{path}</span> })

describe('StoneNativeStack', () => {
  beforeEach(() => {
    navigator.routes = []
    navigator.ready = true
    navigator.onReady = undefined
  })

  it('displays the screen Stone pushed, not only the one it launched with', () => {
    const { stack, shown } = harness()
    expect(shown()).toBe('home')

    act(() => { stack.navigate({ path: '/tasks', element: <span>tasks</span> }) })

    expect(stack.top()?.path).toBe('/tasks')
    expect(shown()).toBe('tasks')
  })

  it('keeps showing the top as the stack deepens, with one route per screen', () => {
    const { stack, shown } = harness()

    act(() => { stack.navigate(page('/tasks')) })
    act(() => { stack.navigate(page('/tasks/42')) })

    expect(shown()).toBe('/tasks/42')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('goes back when Stone goes back, without stacking a second copy of the screen it returns to', () => {
    const { stack, shown } = harness()
    act(() => { stack.navigate(page('/tasks')) })
    act(() => { stack.navigate(page('/tasks/42')) })

    act(() => { stack.pop() })

    expect(shown()).toBe('/tasks')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))

    act(() => { stack.pop() })

    expect(shown()).toBe('home')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('shows the screen that replaced the top one, and the same route navigated to again', () => {
    const { stack, shown } = harness()
    act(() => { stack.navigate(page('/tasks')) })

    act(() => { stack.navigate(page('/login'), 'replace') })
    expect(shown()).toBe('/login')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))

    // A path already on top replaces itself with a fresh screen rather than stacking a duplicate.
    act(() => { stack.navigate(page('/login')) })
    expect(stack.size()).toBe(2)
    expect(shown()).toBe('/login')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('shows the only screen left after a reset, however the reset was made', () => {
    const { stack, shown } = harness()
    act(() => { stack.navigate(page('/tasks')) })

    act(() => { stack.navigate(page('/sign-in'), 'reset') })
    expect(shown()).toBe('/sign-in')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))

    act(() => { stack.navigate(page('/tasks')) })
    act(() => { stack.clear(); stack.navigate(page('/home')) })
    expect(shown()).toBe('/home')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('shows the last of several changes made together', () => {
    const { stack, shown } = harness()
    act(() => { stack.navigate(page('/tasks')) })

    act(() => { stack.pop(); stack.navigate(page('/settings')) })

    expect(shown()).toBe('/settings')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('tells Stone about a swipe back and has nothing more to do about it', () => {
    const { stack, shown } = harness()
    act(() => { stack.navigate(page('/tasks')) })
    act(() => { stack.navigate(page('/tasks/42')) })

    act(() => { navigator.swipeBack() })

    expect(stack.all().map((screen) => screen.path)).toEqual(['/', '/tasks'])
    expect(shown()).toBe('/tasks')
    expect(navigator.routes).toEqual(stack.all().map((screen) => screen.key))
  })

  it('waits for the container to be ready before asking it to go anywhere', () => {
    // A navigation container cannot be navigated before it is ready. Two screens already there at
    // launch (a deep link opening a page on top of the home page) have to be shown once it is.
    navigator.ready = false
    const stack = ScreenStack.create()
    const context: any = {
      data: {},
      event: { fingerprint: () => 'fp' },
      container: { make: (key: string) => (key === 'screenStack' ? stack : undefined) }
    }
    stack.navigate({ path: '/', element: <span>home</span> })
    stack.navigate({ path: '/tasks', element: <span>tasks</span> })

    const { container } = render(<StoneContext.Provider value={context}><StoneNativeStack /></StoneContext.Provider>)
    expect(container.textContent).toBe('home')

    navigator.ready = true
    act(() => { navigator.onReady?.() })

    expect(container.textContent).toBe('tasks')
  })
})

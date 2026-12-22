import React from 'react'
import { render } from '@testing-library/react'

/**
 * The root component of a navigator-driven application, from the built package.
 *
 * The README's recommended entry is `registerRootComponent(() => <StoneNativeStack />)`, imported from
 * `@stone-js/use-react-native/navigation`. The root is mounted outside every event, so it has no container
 * and reaches the stack through the one the build phase published (`currentStack`). That published
 * stack lives in a module variable, and `dist/navigation.js` is a separate bundle that carries its own
 * copy of the module: the build phase fills the copy inside `dist/index.js`, and the navigator reads
 * the other one, which nothing ever fills.
 *
 * Every other test of the navigator imports `src/`, where there is a single module and a single variable,
 * which is why none of them could see it. This one imports what is published.
 */
describe('StoneNativeStack, mounted at the root of a booted application', () => {
  it('reaches the stack the build phase published, as StoneNativeApp does', async () => {
    vi.doMock('@react-navigation/native', () => ({ NavigationContainer: ({ children }: any) => children }))
    vi.doMock('@react-navigation/native-stack', () => ({
      createNativeStackNavigator: () => ({ Navigator: ({ children }: any) => children, Screen: () => null })
    }))
    // `setCurrentScreenStack` is published at runtime but kept out of the declarations on purpose.
    const main = await import('../dist/index.js') as any
    const navigation = await import('../dist/navigation.js') as unknown as {
      StoneNativeStack: (props: { fallback?: React.ReactNode }) => React.ReactElement | null
    }

    const stack = main.ScreenStack.create()
    stack.navigate({ path: '/', element: <span>home</span> })
    // What the build phase does once, before any event (`SetScreenStackMiddleware`).
    main.setCurrentScreenStack(stack)

    // No `StoneContext.Provider` above it: that is what `registerRootComponent` mounts.
    expect(() => render(<navigation.StoneNativeStack fallback={<span>splash</span>} />)).not.toThrow()
  })
})

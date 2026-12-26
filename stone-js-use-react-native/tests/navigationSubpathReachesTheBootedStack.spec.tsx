import React from 'react'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { routerBlueprint } from '@stone-js/router'
import { IPage, Page } from '@stone-js/use-react-core'
import { reactNativeAdapterBlueprint } from '@stone-js/react-native-adapter'
import { stoneApp, stoneBlueprint } from '@stone-js/core'

/**
 * The root component of a navigator-driven application, from the built package.
 *
 * The README's recommended entry is `registerRootComponent(() => <StoneNativeStack />)`, imported from
 * `@stone-js/use-react-native/navigation`. The root is mounted outside every event, so it has no container
 * and reaches the stack through the one the build phase published (`currentStack`). That published
 * stack lives in a module variable, and `dist/navigation.js` used to be a separate bundle that carried its
 * own copy of the module: the build phase filled the copy inside `dist/index.js`, and the navigator read
 * the other one, which nothing ever filled.
 *
 * Every other test of the navigator imports `src/`, where there is a single module and a single variable,
 * which is why none of them could see it. This one imports what is published, through both entry points,
 * the way an application does.
 */
type Entry = { StoneNativeStack: (props: { fallback?: React.ReactNode, screenOptions?: object }) => React.ReactElement | null }

let main: any
let navigation: Entry

@Page('/')
class HomePage implements IPage<any> {
  render (): any { return <span>Home</span> }
}

/** An application that really boots, the way `registerRootComponent`'s caller starts it. */
const boot = async (): Promise<void> => {
  await stoneApp({
    modules: [stoneBlueprint, routerBlueprint, reactNativeAdapterBlueprint, main.useReactNativeBlueprint, HomePage] as any
  }).run()
}

beforeAll(async () => {
  // The native view of the navigator is not under test, and `react-native` is not available here: the
  // navigator is replaced by "render the screen that is on top", which is what a native stack shows.
  // `@react-navigation/native` is the package's own stand-in, a container that renders its children.
  vi.doMock('@react-navigation/native-stack', () => ({
    createNativeStackNavigator: () => ({
      Screen: () => null,
      Navigator: ({ children }: any) => {
        const screens = React.Children.toArray(children) as Array<React.ReactElement<any>>
        return screens[screens.length - 1]?.props.children()
      }
    })
  }))

  main = await import('../dist/index.js')
  navigation = await import('../dist/navigation.js') as unknown as Entry
})

describe('StoneNativeStack, mounted at the root of a booted application', () => {
  it('reaches the stack the build phase published, as StoneNativeApp does', () => {
    const stack = main.ScreenStack.create()
    stack.navigate({ path: '/', element: <span>home</span> })
    // What the build phase does once, before any event (`SetScreenStackMiddleware`). It is published at
    // runtime but kept out of the declarations on purpose.
    main.setCurrentScreenStack(stack)

    // No `StoneContext.Provider` above it: that is what `registerRootComponent` mounts.
    const { container } = render(<navigation.StoneNativeStack fallback={<span>splash</span>} />)

    expect(container.textContent).toBe('home')
  })

  it('says what is missing when nothing has booted, with the renderer\'s own error', () => {
    // The error has to be the one the main entry exports, or an application's `instanceof` on it would
    // not recognise what the navigator throws.
    main.setCurrentScreenStack(undefined)

    expect(() => render(<navigation.StoneNativeStack />)).toThrow(main.UseReactNativeError)
    expect(() => render(<navigation.StoneNativeStack />)).toThrow(/No screen stack yet/)
  })

  it('shows the first screen of an application that really booted, with no context above it', async () => {
    await boot()

    const { container } = render(<navigation.StoneNativeStack fallback={<span>splash</span>} />)

    expect(container.textContent).toBe('Home')
  })

  it('is the README\'s first navigation example', async () => {
    // The line below is copied from the README as written, and the first assertion keeps the two from
    // drifting apart: an example that stops working must fail here before it misleads someone.
    const readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8')
    expect(readme).toContain("import { StoneNativeStack } from '@stone-js/use-react-native/navigation'")
    expect(readme).toContain('registerRootComponent(() => <StoneNativeStack screenOptions={{ headerShown: true }} />)')

    const { StoneNativeStack } = navigation
    let root: () => React.ReactElement = () => <></>
    const registerRootComponent = (component: () => React.ReactElement): void => { root = component }

    registerRootComponent(() => <StoneNativeStack screenOptions={{ headerShown: true }} />)
    const Root = root
    await boot()

    const { container } = render(<Root />)

    expect(container.textContent).toBe('Home')
  })
})

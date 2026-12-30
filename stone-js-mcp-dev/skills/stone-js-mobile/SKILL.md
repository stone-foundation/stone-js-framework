---
name: stone-js-mobile
description: Explains how to build a React Native or Expo app with @stone-js/use-react-native and @stone-js/react-native-adapter in a JavaScript or TypeScript project, covering the order of the entry file, withStone in metro.config.js and .stone/modules.ts, pages as screens, useNavigate and useGoBack, StoneNativeApp and StoneNativeStack, deep links and the launch URL, failures at launch, and testing screens under Node and jsdom. Load when writing or debugging a native app, on a blank or error screen at launch, on "No screen stack yet", or on "Failed to resolve import react-native".
---

# Stone.js on a phone

A screen is a `@Page`. The adapter (`@stone-js/react-native-adapter`) turns the launch URL, deep links and in-app
navigation into events, and the renderer (`@stone-js/use-react-native`) pushes what a page resolves onto a
`ScreenStack`. Pages, layouts and `head()` are the ones of `stone-js-react`, routes are `stone-js-routing`'s, services
and providers are `stone-js-config`'s: this skill is what is native.

Everything here was run under Node and jsdom against the real adapter and renderer. Nothing was run on a device or a
simulator: what that leaves out is in "Known limits".

## Enable it

Enable the adapter and the renderer by decorator on the application class, or by blueprint, never by a third way:

```ts
import { Routing } from '@stone-js/router'
import { StoneApp } from '@stone-js/core'
import { ReactNative } from '@stone-js/react-native-adapter'
import { UseReactNative } from '@stone-js/use-react-native'

@Routing()
@ReactNative()
@UseReactNative()
@StoneApp({ name: 'my-app' })
export class Application {}
```

The imperative form lists the router and the adapter, and `defineStoneReactNativeApp` brings the renderer:

```js
import { routerBlueprint } from '@stone-js/router'
import { reactNativeAdapterBlueprint } from '@stone-js/react-native-adapter'
import { defineStoneReactNativeApp } from '@stone-js/use-react-native'

export const Application = defineStoneReactNativeApp({ name: 'my-app' }, [routerBlueprint, reactNativeAdapterBlueprint])
```

- Do not leave `routerBlueprint` out of the list (the renderer README's example does). The application boots without
  an error and every route answers the error screen, with no title: no router, no route.
- `@StoneApp` is the decorator closest to the class, as everywhere.

## The entry file, in order

```ts
import 'react-native-url-polyfill/auto'

if (typeof globalThis.TextEncoder === 'undefined') {
  require('fast-text-encoding')
}

import { stoneApp } from '@stone-js/core'
import { registerRootComponent } from 'expo'
import { modules } from './.stone/modules'
import App from './App'

stoneApp({ modules }).run().catch((error) => { console.error('Stone.js did not start', error) })

registerRootComponent(App)
```

- The URL polyfill comes first. React Native's `URL` has no usable `pathname`, which the router reads on every event.
- The `TextEncoder` guard is for engines that lack it. The event fingerprint is base64, built with `Buffer` when there
  is one and with `TextEncoder` when there is not: with neither, every page fails with
  `TypeError: TextEncoder is not a constructor`.
- `run()` is called before `registerRootComponent`. The root component reads the screen stack that the build phase
  publishes, so a root mounted before it throws `UseReactNativeError: No screen stack yet. ...` and the app red-screens.
  Mounted after, the root needs no event: it shows its `fallback` until the launch screen is on the stack.
- End `run()` with a `.catch`. It rejects when the build phase fails (a provider that throws, for instance) and nothing
  else reports that. A page that throws does not reject it, see "A blank or error screen".

## metro.config.js

Metro has no `import.meta.glob`, so the modules are collected before it bundles:

```js
const { getDefaultConfig } = require('expo/metro-config')
const { withStone } = require('@stone-js/use-react-native/metro')

module.exports = withStone(getDefaultConfig(__dirname), __dirname)
```

- `withStone` writes `.stone/modules.ts` when Metro starts and prints `[Stone.js] 3 modules collected`. It imports every
  `.ts`, `.tsx`, `.js`, `.jsx` and `.mjs` file under `app/`, at any depth, except `*.spec.*`, `*.test.*` and `.d.ts`.
- A new file under `app/` is not seen by a running Metro: restart it. Editing a file that exists needs nothing.
- Add `.stone/` to `.gitignore` and never edit it.
- Every file under `app/` loads when the app starts. A file that imports a native module at its top level loads that
  module at launch, and under a test the same file needs a stub (see "Test it").

## Screens

```tsx
import { Pressable, Text, View } from 'react-native'
import { ILogger } from '@stone-js/core'
import { Page, ReactIncomingEvent, PageRenderContext, useGoBack, useNavigate } from '@stone-js/use-react-native'

@Page('/', { name: 'home' })
export class HomeScreen {
  head (): { title: string } { return { title: 'Home' } }

  render () {
    const navigate = useNavigate()

    return (
      <View>
        <Pressable onPress={() => navigate({ name: 'tasks.show', params: { id: 42 } })}><Text>Open task 42</Text></Pressable>
      </View>
    )
  }
}

@Page('/tasks/:id', { name: 'tasks.show' })
export class TaskScreen {
  private readonly logger: ILogger

  constructor ({ logger }: { logger: ILogger }) { this.logger = logger }

  handle (event: ReactIncomingEvent): { id: string, tab: string } {
    const id = event.getParam('id', '')
    this.logger.debug(`task ${id}`)
    return { id, tab: event.query.get('tab') ?? 'details' }
  }

  head ({ data }: { data: { id: string } }): { title: string } { return { title: `Task ${data.id}` } }

  render ({ data }: PageRenderContext<{ id: string, tab: string }>) {
    const { goBack, canGoBack } = useGoBack()

    return (
      <View>
        <Text>{data?.id} {data?.tab}</Text>
        {canGoBack && <Pressable onPress={() => goBack()}><Text>Back</Text></Pressable>}
      </View>
    )
  }
}
```

The imperative twin is a factory, as on the web (`stone-js-react`):

```jsx
import { Text, View } from 'react-native'
import { definePage } from '@stone-js/use-react-native'

export const Task = () => ({
  handle: (event) => ({ id: event.getParam('id', '') }),
  head: ({ data }) => ({ title: `Task ${data.id}` }),
  render: ({ data }) => <View><Text>{data?.id}</Text></View>
})
export const TaskPage = definePage(Task, { path: '/tasks/:id', name: 'tasks.show' })
```

- A page names the services it needs by destructuring its first constructor parameter. The container hands itself to
  the constructor, so a parameter property (`constructor (private logger: ILogger)`) receives the container.
- `head().title` is what a native navigator shows in its header, and it is the `title` of the screen on the stack.
- Read a route parameter with `event.getParam('id')` and a query value with `event.query.get('tab')`. A browser or
  native event also answers `event.get('tab')`, which looks at the route parameters, then the query, then the cookies,
  then the metadata: do not rely on that order.
- `render` runs as React renders: hooks (`useNavigate`, `useGoBack`) go inside it, as in a web page.

## Navigating

```ts
navigate('/tasks/42')                                   // push a screen
navigate('/tasks/42', 'replace')                        // swap the top screen
navigate('/sign-in', 'reset')                           // clear the stack, then show it
navigate({ name: 'tasks.show', params: { id: 42 } })    // by route name
```

- `navigate` goes through the router, so a screen never renders another screen itself. A path equal to the top
  screen's path replaces it instead of stacking a twin.
- `useGoBack()` returns `{ goBack, canGoBack }`. `goBack` pops the top screen, and does nothing when one screen is left,
  where `canGoBack` is `false`: let the platform leave the app then (the hardware back button on Android).
- `useScreens()` and `useScreenStack()` give the screens (oldest first) and the stack itself.

### What shows the stack

- `StoneNativeApp` shows the top screen and nothing else. It needs nothing installed: mount it as the root
  (`registerRootComponent(() => <StoneNativeApp fallback={<Splash />} />)`).
- `StoneNativeStack` is imported from `@stone-js/use-react-native/navigation` and needs `@react-navigation/native`,
  `@react-navigation/native-stack`, `react-native-screens` and `react-native-safe-area-context`. It was not run here:
  see "Known limits" before building on it.

## Deep links and the launch URL

The adapter reads everything after the application's own scheme as the path, and keeps the scheme on the event:

| Link | Route that answers | What the event says |
|---|---|---|
| `myapp://discover` | `/discover` | `event.protocol` is `myapp` |
| `myapp://tasks/42` | `/tasks/:id` with `id` `42` | `event.protocol` is `myapp` |
| `stone://?name=Ada` | `/` | `event.query.get('name')` is `Ada` |
| `https://example.test/tasks/9` | `/tasks/9` | `http` and `https` keep their host |
| `/tasks/9` (in-app) | `/tasks/9` | resolved against `stone://app` |

- The adapter reads the launch URL with `Linking.getInitialURL()` and subscribes to `Linking` for the links that arrive
  while the app runs: the launch URL becomes the first screen, a later link pushes another.
- `stone.reactNative.baseUrl` is the base an in-app path resolves against (`stone://app` by default).
- Do not normalize a deep link before handing it over: the adapter reads everything after the scheme as the path.

### A navigation source of your own

The adapter creates the `NavigationSource` itself. Supply one to choose the linking module, in a blueprint module or in
a configuration: both reach the adapter and the router's navigator.

```ts
import { stoneApp } from '@stone-js/core'
import { NavigationSource } from '@stone-js/react-native-adapter'

const navigation = NavigationSource.create({ linkingResolver: async () => myLinkingModule })

await stoneApp({ modules: [Application, HomeScreen, { stone: { reactNative: { navigationSource: navigation } } }] }).run()
```

The same key set from a `@Configuration()` or a `defineConfig()` works the same. Set `stone.router.navigator` only to
replace how `router.navigate` is performed: by default it pushes into the adapter's source.

## A blank or error screen at launch

A page that throws does not reject `run()`. The adapter logs it at the `error` level and the renderer shows the
fallback error page as a screen, with no title. Read the log first: `Rendering an error page for /: Error: ...` names
the route and the error. To catch it in code or in a test, give the application a logger:

```ts
const logged: string[] = []
const logger = { error: (...args: unknown[]) => { logged.push(args.map(String).join(' ')) }, warn () {}, info () {}, debug () {}, trace () {}, log () {} }

@StoneApp({ name: 'my-app', logger: { resolver: () => logger } })
```

An unknown route is also a screen (`/nowhere` is pushed with the error page): the stack grows, nothing crashes.

## Test it

Under Node there is no React Native, and each screen imports its components at the top of the file, so the specifier
has to resolve. Point it at a stub that renders DOM elements, which is enough to build a screen and to mount one in
jsdom. `vitest.config.ts`:

```ts
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics,
  resolve: {
    alias: { 'react-native': fileURLToPath(new URL('./tests/stubs/react-native.ts', import.meta.url)) }
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.spec.{ts,tsx}'],
    server: { deps: { inline: ['@stone-js/testing'] } }
  }
})
```

`tests/stubs/react-native.ts`:

```ts
import { createElement } from 'react'

export const View = 'div'
export const Text = 'span'
export const Pressable = ({ onPress, children }: any) => createElement('button', { onClick: onPress }, children)
export const Linking = { getInitialURL: async () => null, addEventListener: () => ({ remove: () => {} }) }

export default { View, Text, Pressable, Linking }
```

- Without the alias a test dies with `Cannot find package 'react-native' imported from .../app/<Screen>.tsx`.
- `createTestApp` discovers every file under `app/`, so every native module a file imports at its top level (`expo-*`,
  a camera, secure storage) needs its own alias to a stub. List the modules instead to avoid that:
  `createTestApp({ modules: [Application, HomeScreen, TaskScreen], platform: REACT_NATIVE_PLATFORM })`.
- `inline: ['@stone-js/testing']` makes Vite load the discovered `.ts` and `.tsx` files. A copy installed from npm sits
  in `node_modules`, where Node's own `import()` would load it and cannot read TypeScript, or JSX in a JavaScript
  project. It was not reproduced from inside the monorepo, where the packages are linked.

The route, the loader and the title, through the kernel the phone runs, with a test adapter:

```ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { REACT_NATIVE_PLATFORM } from '@stone-js/react-native-adapter'

it('resolves a task screen with its query', async () => {
  const app = await createTestApp({ platform: REACT_NATIVE_PLATFORM })
  const response = await app.send(makeIncomingBrowserEvent({ url: '/tasks/42?tab=notes' }))

  expect(response.statusCode).toBe(200)
  expect((response.content as any).head.title).toBe('Task 42')
})
```

- Send a path (`/tasks/42`) or `stone://app/tasks/42`. `makeIncomingBrowserEvent({ url: 'myapp://tasks/42' })` answers
  `404` with `Route /42 could not be found`: the helper parses the URL as it is and does not do what the adapter does
  with a scheme. Test the scheme with the real adapter, below.

The stack and the deep links, with the real adapter (the kernel, the router, the adapter and the renderer are the ones
of a device; only the platform's `Linking` is replaced):

```ts
import { stoneApp } from '@stone-js/core'
import { NavigationSource } from '@stone-js/react-native-adapter'
import { ScreenStack } from '@stone-js/use-react-native'
import { Application } from '../app/Application'
import { HomeScreen, TaskScreen } from '../app/screens'

describe('navigation', () => {
  const screens = ScreenStack.create()
  const navigation = NavigationSource.create()
  const settle = async (): Promise<void> => { await new Promise((resolve) => setImmediate(resolve)) }

  beforeAll(async () => {
    const source = { stone: { reactNative: { navigationSource: navigation }, useReactNative: { screenStack: screens } } }
    await stoneApp({ modules: [Application, HomeScreen, TaskScreen, source] }).run()
  })

  it('launches on the home screen', () => {
    expect(screens.top()?.path).toBe('/')
    expect(screens.top()?.title).toBe('Home')
  })

  it('reads a deep link of the application scheme as a path', async () => {
    navigation.navigate('myapp://tasks/7?tab=notes')
    await settle()

    expect(screens.top()?.path).toBe('/tasks/7')
    expect(screens.top()?.title).toBe('Task 7')
    expect(screens.size()).toBe(2)
  })
})
```

To mount a screen in jsdom (the root component, `useNavigate`, `useGoBack`), read `references/testing-screens.md`.

## Pitfalls

- Every route answers an error screen with no title, and nothing throws. Cause: no router in an imperative application.
  Fix: list `routerBlueprint` (or `@Routing()`).
- `UseReactNativeError: No screen stack yet. The renderer publishes it during the build phase...`. Cause: the root
  component rendered before `stoneApp(...).run()` was called. Fix: call `run()` first, as in the entry file.
- `Error: Failed to resolve import "react-native" from ".../react-native-adapter/dist/index.js"`, in a jsdom test.
  Cause: the adapter keeps a literal `'react-native'` specifier for Metro, and Vite's client transform resolves it.
  Fix: the `alias` above. A test in the `node` environment does not hit it.
- `Cannot find package 'react-native' imported from .../app/<Screen>.tsx`. Cause: a screen imports it and no alias exists.
- `404` with `Route /42 could not be found` for `myapp://tasks/42` in a test. Cause: `makeIncomingBrowserEvent` does not
  read a scheme. Fix: a path in `createTestApp`; the real adapter for a scheme.
- A new screen is missing on the device. Cause: `.stone/modules.ts` is written when Metro starts. Fix: restart Metro.
- `TypeError: TextEncoder is not a constructor` on every page. Cause: no `Buffer` and no `TextEncoder` in the engine.
  Fix: the guard in the entry file.

## Known limits

Not run on a device or a simulator, and so not to be taken as verified:

- `StoneNativeStack`. On 0.8.20 it never navigated to a screen pushed after the first: it declared the screens, and a
  native navigator only moves when an action is dispatched. It now asks the navigator for the screen on top of Stone's
  stack, by name, every time it changes. The package's tests drive a stand-in that keeps the state React Navigation's
  router keeps, not the library, and it was not run on a device. `StoneNativeApp` is replayed (it shows the top screen
  after `navigate`, `goBack` and `reset`) and needs nothing installed.
- On 0.8.20 a screen pushed between the first render of `useScreens()` and its subscription was never shown: the hook
  read the stack once and subscribed in an effect, so an emit in that window was lost and `StoneNativeApp` kept its
  `fallback` while the stack held a screen (a splash that never goes away, as a pilot reported on Android). The hook now
  reads the stack again right after it subscribes, so the launch screen is shown whichever finishes first. The window is
  replayed in jsdom (a screen pushed by a sibling during the first render); the race on a device was not reproduced.
- The environment under Metro. `@stone-js/env` reads `process.env[key]` when asked, and a device does not fill
  `process.env` with your variables. A pilot froze the values in `app.config.js` (`expo.extra`), read them with
  `expo-constants` and copied them into the blueprint from a `@Configuration`. This is Expo's side and was not run.
- The URL polyfill, the Hermes `TextEncoder` and Metro's own bundling: stated by the package READMEs, not run.
- `"scheme": "myapp"` in `app.json`, which a deep link needs on a device (the starters declare it).
- `require('@stone-js/use-react-native/metro')` from `metro.config.js` loads an ES module from a CommonJS file. It ran on
  Node 24. Node loads it without a flag from 20.19 and 22.12 on, and the packages' `engines` field says `>=18.17`.
- The `native` build target (`stone dev native`, `stone build native`), which only collects the modules and calls Expo.
- Translations under Metro: the CLI scan of `stone-js-i18n` does not run there, so catalogs are given inline
  (`@I18n({ resources })`); that form works under Node and jsdom, it was not run under Metro.

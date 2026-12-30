# Mounting screens in jsdom

The Node tests of `stone-js-mobile` check routes, titles and the stack. To see what a screen renders, and to press
what it shows, mount `StoneNativeApp` in jsdom with the same stub of `react-native`.

Use the `vitest.config.ts` and the stub of the skill. Ask for jsdom in the file that needs it, with the first line
`// @vitest-environment jsdom`, so the other tests stay in the `node` environment.

- The alias is required here and not only for the screens: the adapter keeps a literal `'react-native'` specifier for
  Metro, and Vite's client transform resolves it. Without the alias the file fails with
  `Failed to resolve import "react-native" from ".../react-native-adapter/dist/index.js"`.
- Call `stoneApp(...).run()` before the root renders, as the entry file does. A root rendered first throws
  `No screen stack yet`.
- The root needs no event of its own: it reads the stack that the build phase published, and shows its `fallback`
  while the stack is empty.

```tsx
// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { stoneApp } from '@stone-js/core'
import { ScreenStack, StoneNativeApp } from '@stone-js/use-react-native'
import { Application } from '../app/Application'
import { HomeScreen, TaskScreen } from '../app/screens'

const settle = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 100)) }

const press = async (label: string): Promise<void> => {
  const button = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent === label)
  button?.click()
  await settle()
}

it('shows the launch screen, pushes a task and goes back', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  const screens = ScreenStack.create()
  const source = { stone: { useReactNative: { screenStack: screens } } }

  const running = stoneApp({ modules: [Application, HomeScreen, TaskScreen, source] }).run()
  createRoot(document.getElementById('root') as HTMLElement).render(createElement(StoneNativeApp))
  await running
  await settle()

  expect(document.body.textContent).toContain('Open task 42')

  await press('Open task 42')
  expect(document.body.textContent).toContain('42 details')
  expect(screens.size()).toBe(2)

  await press('Back')
  expect(document.body.textContent).toContain('Open task 42')
  expect(screens.size()).toBe(1)
})
```

`useNavigate()` and `useGoBack()` work inside a mounted screen because the container of the event is its context.
On the first screen `canGoBack` is `false`, so the `Back` button of `TaskScreen` is not rendered until a second screen
is on the stack.

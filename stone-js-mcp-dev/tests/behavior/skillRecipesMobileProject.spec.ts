import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { skillBlocks, codeUnder } from './skillSnippets'
import { VITEST, cleanup, exec, writeProject, type Files } from './skillBuilds'

/**
 * `stone-js-mobile`, the test half: a Vitest project is written from the skill's own files (the config, the stub of
 * `react-native`, the application, the screens and the tests) and run with Vitest, in the `node` environment and
 * in jsdom. What the skill says of the config, of the alias and of the root component is read from that run.
 *
 * The project is written under the system temporary directory, outside the repository, and its `node_modules` is
 * the one of this package, so the adapter, the renderer and the test tools are the ones built from the workspace.
 */

const SKILL = 'stone-js-mobile/SKILL.md'
const REFERENCE = 'stone-js-mobile/references/testing-screens.md'

afterAll(cleanup)

/** The block of a skill file whose text contains `marker`. */
function block (path: string, marker: string): string {
  const found = skillBlocks(path).find((candidate) => candidate.code.includes(marker))
  if (found === undefined) { throw new Error(`${path} has no block containing ${marker}`) }
  return found.code
}

const CONFIG = block(SKILL, 'defineConfig({')
const STUB = block(SKILL, 'export const Pressable')

/** A project that holds what the skill gives, and what a test adds around it. */
function project (changes: Files = {}): string {
  return writeProject({
    'package.json': JSON.stringify({ name: 'recipe', private: true, type: 'module', version: '0.0.0' }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: false, skipLibCheck: true, noEmit: true },
      include: ['app', 'tests']
    }),
    'vitest.config.ts': CONFIG,
    'tests/stubs/react-native.ts': STUB,
    'app/Application.ts': codeUnder(SKILL, 'Enable it', 'ts')[0],
    'app/screens.tsx': codeUnder(SKILL, 'Screens', 'tsx')[0],
    'tests/resolve.spec.ts': block(SKILL, 'resolves a task screen'),
    'tests/navigation.spec.ts': block(SKILL, "describe('navigation'"),
    'tests/screens.dom.spec.tsx': block(REFERENCE, '@vitest-environment jsdom'),
    ...changes
  })
}

const vitest = async (root: string, ...args: string[]): Promise<{ ok: boolean, output: string }> =>
  await exec('node', [VITEST, 'run', ...args], root)

describe('stone-js-mobile: testing screens', () => {
  it('runs the config, the stub and the three tests of the skill and its reference', async () => {
    const outcome = await vitest(project())

    expect(outcome.output).toContain('3 passed')
    expect(outcome.output).toContain('Test Files  3 passed (3)')
    expect(outcome.ok).toBe(true)
  }, 240_000)

  it('dies without the alias of react-native', async () => {
    const root = project({ 'vitest.config.ts': CONFIG.replace(/ {2}resolve: \{\n[^\n]*\n {2}\},\n/, '') })
    expect(readFileSync(join(root, 'vitest.config.ts'), 'utf-8')).not.toContain('alias')

    const outcome = await vitest(root, 'tests/resolve.spec.ts')

    expect(outcome.ok).toBe(false)
    expect(outcome.output).toContain("Cannot find package 'react-native'")
  }, 240_000)

  it('answers 404 to a scheme link sent through createTestApp, and 200 to the path', async () => {
    const root = project({
      'tests/scheme.spec.ts': `
import { createTestApp } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { REACT_NATIVE_PLATFORM } from '@stone-js/react-native-adapter'

it('does not read a scheme', async () => {
  const app = await createTestApp({ platform: REACT_NATIVE_PLATFORM })
  const asked = async (url: string): Promise<number> => (await app.send(makeIncomingBrowserEvent({ url }))).statusCode

  expect(await asked('/tasks/42')).toBe(200)
  expect(await asked('stone://app/tasks/42')).toBe(200)
  expect(await asked('myapp://tasks/42')).toBe(404)
})
`
    })

    const outcome = await vitest(root, 'tests/scheme.spec.ts')

    expect(outcome.output).toContain('1 passed')
    expect(outcome.ok).toBe(true)
  }, 240_000)

  it('fails to resolve react-native from the adapter in jsdom, and mounts a root before run() only to throw', async () => {
    const adapter = `
// @vitest-environment jsdom
import { NavigationSource } from '@stone-js/react-native-adapter'

it('loads the adapter', () => { expect(NavigationSource).toBeDefined() })
`
    const withoutAlias = project({
      'vitest.config.ts': CONFIG.replace(/ {2}resolve: \{\n[^\n]*\n {2}\},\n/, ''),
      'tests/adapter.dom.spec.ts': adapter
    })
    const failed = await vitest(withoutAlias, 'tests/adapter.dom.spec.ts')

    expect(failed.ok).toBe(false)
    expect(failed.output).toContain('Failed to resolve import "react-native" from')

    const early = project({
      'tests/early.dom.spec.tsx': `
// @vitest-environment jsdom
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { StoneNativeApp } from '@stone-js/use-react-native'

it('mounts a root before run()', () => {
  document.body.innerHTML = '<div id="root"></div>'
  flushSync(() => { createRoot(document.getElementById('root') as HTMLElement).render(createElement(StoneNativeApp)) })
})
`
    })
    const thrown = await vitest(early, 'tests/early.dom.spec.tsx')

    expect(thrown.ok).toBe(false)
    expect(thrown.output).toContain('No screen stack yet')
  }, 240_000)

  it('replaces the top screen and resets the stack from a mounted screen', async () => {
    const root = project({
      'tests/stack.dom.spec.tsx': `
// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Pressable, Text, View } from 'react-native'
import { stoneApp } from '@stone-js/core'
import { NavigationSource } from '@stone-js/react-native-adapter'
import { Page, ScreenStack, StoneNativeApp, useNavigate } from '@stone-js/use-react-native'
import { Application } from '../app/Application'
import { HomeScreen, TaskScreen } from '../app/screens'

@Page('/menu', { name: 'menu' })
class MenuScreen {
  render () {
    const navigate = useNavigate()

    return (
      <View>
        <Pressable onPress={() => navigate('/tasks/1', 'replace')}><Text>Replace</Text></Pressable>
        <Pressable onPress={() => navigate('/', 'reset')}><Text>Reset</Text></Pressable>
      </View>
    )
  }
}

const settle = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 100)) }
const press = async (label: string): Promise<void> => {
  const button = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent === label)
  button?.click()
  await settle()
}

it('replaces the top screen, then resets the stack', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  const screens = ScreenStack.create()
  const navigation = NavigationSource.create()
  const source = { stone: { reactNative: { navigationSource: navigation }, useReactNative: { screenStack: screens } } }

  await stoneApp({ modules: [Application, HomeScreen, TaskScreen, MenuScreen, source] }).run()
  createRoot(document.getElementById('root') as HTMLElement).render(createElement(StoneNativeApp))
  await settle()

  navigation.navigate('/menu')
  await settle()
  expect(screens.all().map((screen) => screen.path)).toEqual(['/', '/menu'])

  await press('Replace')
  expect(screens.all().map((screen) => screen.path)).toEqual(['/', '/tasks/1'])

  navigation.navigate('/menu')
  await settle()
  expect(screens.size()).toBe(3)

  await press('Reset')
  expect(screens.all().map((screen) => screen.path)).toEqual(['/'])
  expect(document.body.textContent).toContain('Open task 42')
})
`
    })

    const outcome = await vitest(root, 'tests/stack.dom.spec.tsx')

    expect(outcome.output).toContain('1 passed')
    expect(outcome.ok).toBe(true)
  }, 240_000)

  it('imports every file under app/ when it discovers the application, and only the listed ones otherwise', async () => {
    const root = project({
      'app/Camera.tsx': "import { CameraView } from 'expo-camera'\nexport const Camera = CameraView\n",
      'tests/discovery.spec.ts': `
import { createTestApp } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { REACT_NATIVE_PLATFORM } from '@stone-js/react-native-adapter'
import { Application } from '../app/Application'
import { HomeScreen, TaskScreen } from '../app/screens'

it('fails on a native module no alias stands for', async () => {
  await expect(createTestApp({ platform: REACT_NATIVE_PLATFORM })).rejects.toThrow(/expo-camera/)
})

it('does not import what it is not given', async () => {
  const app = await createTestApp({ modules: [Application, HomeScreen, TaskScreen], platform: REACT_NATIVE_PLATFORM })

  expect((await app.send(makeIncomingBrowserEvent({ url: '/tasks/1' }))).statusCode).toBe(200)
})
`
    })

    const outcome = await vitest(root, 'tests/discovery.spec.ts')

    expect(outcome.output).toContain('2 passed')
    expect(outcome.ok).toBe(true)
  }, 240_000)

  it('loses a screen pushed between the first render of the stack and its subscription', async () => {
    const root = project({
      'tests/late.dom.spec.tsx': `
// @vitest-environment jsdom
import { createElement, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { stoneApp } from '@stone-js/core'
import { ScreenStack, StoneNativeApp, useScreenStack } from '@stone-js/use-react-native'
import { Application } from '../app/Application'
import { HomeScreen, TaskScreen } from '../app/screens'

const settle = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 100)) }

/** The same hook with one more read after it subscribes. */
const Reading = (): any => {
  const stack = useScreenStack()
  const [list, setList] = useState(() => stack.all())
  useEffect(() => { setList(stack.all()); return stack.subscribe(setList) }, [stack])
  return list[list.length - 1]?.element ?? createElement('i', null, 'splash')
}

async function mount (show: () => any, screens: any): Promise<string> {
  let pushed = false
  // Renders after the stack's reader in the same pass, so it pushes before the reader's effect has subscribed.
  const Pusher = (): null => {
    if (!pushed) { pushed = true; screens.navigate({ path: '/late', element: createElement('b', null, 'late') }) }
    return null
  }
  document.body.innerHTML = '<div id="root"></div>'
  createRoot(document.getElementById('root') as HTMLElement).render(createElement('div', null, createElement(show), createElement(Pusher)))
  await settle()
  return document.body.textContent as string
}

it('shows the fallback while the stack holds a screen', async () => {
  const screens = ScreenStack.create()
  await stoneApp({ modules: [Application, HomeScreen, TaskScreen, { stone: { useReactNative: { screenStack: screens } } }] }).run()
  screens.clear()

  expect(await mount(() => createElement(StoneNativeApp, { fallback: createElement('i', null, 'splash') }), screens)).toBe('splash')
  expect(screens.size()).toBe(1)

  screens.clear()
  expect(await mount(Reading, screens)).toBe('late')
})
`
    })

    const outcome = await vitest(root, 'tests/late.dom.spec.tsx')

    expect(outcome.output).toContain('1 passed')
    expect(outcome.ok).toBe(true)
  }, 240_000)
})

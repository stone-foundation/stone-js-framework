import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stoneApp, toBase64 } from '@stone-js/core'
import { codeUnder, runSnippet } from './skillSnippets'

/**
 * `stone-js-mobile`, under Node: the application, the screens and the deep links of the skill are run through the
 * real adapter and the real renderer. Only the platform is replaced (a `react-native` stub and a fake `Linking`),
 * which is what a Node test of a native application does too.
 *
 * What needs a Vitest project of its own (the config, the stub, the jsdom mount) is in
 * `skillRecipesMobileProject.spec.ts`. Nothing here ran on a device, and the skill says so.
 */

const SKILL = 'stone-js-mobile/SKILL.md'

/** What `react-native` is under Node: elements that stand for the components, enough to build a screen. */
const REACT_NATIVE = { View: 'View', Text: 'Text', Pressable: 'Pressable' }
const modules = { 'react-native': () => REACT_NATIVE }

const settle = async (): Promise<void> => await new Promise((resolve) => setTimeout(resolve, 50))

/** The stack the renderer fills and the source the adapter listens to, handed over as the skill's test does. */
async function launch (application: unknown[], source: any = undefined): Promise<{ screens: any, navigation: any }> {
  const { ScreenStack } = await import('@stone-js/use-react-native')
  const { NavigationSource } = await import('@stone-js/react-native-adapter')
  const screens = ScreenStack.create()
  const navigation = source ?? NavigationSource.create()

  await stoneApp({
    modules: [...application, { stone: { reactNative: { navigationSource: navigation }, useReactNative: { screenStack: screens } } }]
  }).run()

  return { screens, navigation }
}

const paths = (screens: any): string[] => screens.all().map((screen: any) => screen.path)
const titles = (screens: any): Array<string | undefined> => screens.all().map((screen: any) => screen.title)

/** Screens of the test, around the ones of the skill: they say what the event carried. */
const AROUND = `
import { Text, View } from 'react-native'
import { Page } from '@stone-js/use-react-native'

@Page('/probe/:id', { name: 'probe' })
export class Probe {
  handle (event: any) { return { text: [event.protocol, event.getParam('id'), event.query.get('name'), event.get('name')].join('|') } }
  head ({ data }: any) { return { title: data.text } }
  render () { return <View><Text>probe</Text></View> }
}

@Page('/discover', { name: 'discover' })
export class Discover {
  head () { return { title: 'Discover' } }
  render () { return <View><Text>discover</Text></View> }
}
`

describe('stone-js-mobile: enable the renderer and the adapter', () => {
  it('runs the screens of the skill by decorator: the launch screen, the data, the title', async () => {
    const { Application } = await runSnippet(codeUnder(SKILL, 'Enable it', 'ts')[0])
    const { HomeScreen, TaskScreen } = await runSnippet(codeUnder(SKILL, 'Screens', 'tsx')[0], modules, { jsx: true })
    const { screens, navigation } = await launch([Application, HomeScreen, TaskScreen])

    expect(paths(screens)).toEqual(['/'])
    expect(titles(screens)).toEqual(['Home'])

    navigation.navigate('/tasks/42?tab=notes')
    await settle()

    expect(paths(screens)).toEqual(['/', '/tasks/42'])
    expect(titles(screens)).toEqual(['Home', 'Task 42'])
  })

  it('replaces the top screen when a path equals it, instead of stacking a twin', async () => {
    const { Application } = await runSnippet(codeUnder(SKILL, 'Enable it', 'ts')[0])
    const { HomeScreen, TaskScreen } = await runSnippet(codeUnder(SKILL, 'Screens', 'tsx')[0], modules, { jsx: true })
    const { screens, navigation } = await launch([Application, HomeScreen, TaskScreen])

    navigation.navigate('/tasks/1')
    await settle()
    navigation.navigate('/tasks/1')
    await settle()
    navigation.navigate('/tasks/2')
    await settle()

    expect(paths(screens)).toEqual(['/', '/tasks/1', '/tasks/2'])
  })

  it('runs the imperative twin, and answers the error screen without the router in the list', async () => {
    const [source] = codeUnder(SKILL, 'Enable it', 'js')
    const factory = codeUnder(SKILL, 'Screens', 'jsx')[0]

    const withRouter = await runSnippet(source)
    const screensWith = await runSnippet(factory, modules, { jsx: true })
    const ok = await launch([withRouter.Application, screensWith.TaskPage])
    ok.navigation.navigate('/tasks/5')
    await settle()

    expect(titles(ok.screens)).toEqual([undefined, 'Task 5'])

    const withoutRouter = await runSnippet(source.replace('[routerBlueprint, reactNativeAdapterBlueprint]', '[reactNativeAdapterBlueprint]'))
    const screensWithout = await runSnippet(factory, modules, { jsx: true })
    const broken = await launch([withoutRouter.Application, screensWithout.TaskPage])
    broken.navigation.navigate('/tasks/5')
    await settle()

    expect(paths(broken.screens)).toEqual(['/', '/tasks/5'])
    expect(titles(broken.screens)).toEqual([undefined, undefined])
  })

  it('rejects run() when the build phase fails', async () => {
    const { Application } = await runSnippet(codeUnder(SKILL, 'Enable it', 'ts')[0])
    const { Broken } = await runSnippet(`
import { Provider } from '@stone-js/core'

@Provider()
export class Broken { register () { throw new Error('provider failed') } }
`)

    await expect(stoneApp({ modules: [Application, Broken] }).run()).rejects.toThrow('provider failed')
  })
})

describe('stone-js-mobile: deep links and the launch URL', () => {
  async function boot (source?: unknown): Promise<{ screens: any, navigation: any }> {
    const { Application } = await runSnippet(codeUnder(SKILL, 'Enable it', 'ts')[0])
    const { HomeScreen, TaskScreen } = await runSnippet(codeUnder(SKILL, 'Screens', 'tsx')[0], modules, { jsx: true })
    const { Probe, Discover } = await runSnippet(AROUND, modules, { jsx: true })

    return await launch([Application, HomeScreen, TaskScreen, Probe, Discover], source)
  }

  it('reads everything after the application scheme as the path, and keeps the scheme on the event', async () => {
    const { screens, navigation } = await boot()

    navigation.navigate('myapp://discover')
    await settle()
    navigation.navigate('myapp://tasks/42')
    await settle()
    navigation.navigate('myapp://probe/9?name=Ada')
    await settle()
    navigation.navigate('https://example.test/tasks/9')
    await settle()
    navigation.navigate('stone://?name=Ada')
    await settle()

    expect(paths(screens)).toEqual(['/', '/discover', '/tasks/42', '/probe/9', '/tasks/9', '/'])
    expect(titles(screens)).toEqual(['Home', 'Discover', 'Task 42', 'myapp|9|Ada|Ada', 'Task 9', 'Home'])
  })

  it('resolves an in-app path against stone://app', async () => {
    const { screens, navigation } = await boot()

    navigation.navigate('/probe/3')
    await settle()

    expect(titles(screens)[1]).toBe('stone|3||')
  })

  it('shows the launch URL first and then the links that arrive while the app runs', async () => {
    const { NavigationSource } = await import('@stone-js/react-native-adapter')
    const listeners: Array<(event: { url: string }) => void> = []
    const linking = {
      getInitialURL: async () => 'myapp://tasks/3',
      addEventListener: (_type: string, listener: (event: { url: string }) => void) => {
        listeners.push(listener)
        return { remove: () => { listeners.length = 0 } }
      }
    }
    const { screens } = await boot(NavigationSource.create({ linkingResolver: async () => linking as any }))

    expect(paths(screens)).toEqual(['/tasks/3'])

    listeners[0]({ url: 'myapp://discover' })
    await settle()

    expect(paths(screens)).toEqual(['/tasks/3', '/discover'])
  })

  it('resolves an in-app path against stone.reactNative.baseUrl, and leaves the last screen in place', async () => {
    const { Application } = await runSnippet(codeUnder(SKILL, 'Enable it', 'ts')[0])
    const { HomeScreen, TaskScreen } = await runSnippet(codeUnder(SKILL, 'Screens', 'tsx')[0], modules, { jsx: true })
    const { Probe } = await runSnippet(AROUND, modules, { jsx: true })
    const { screens, navigation } = await launch([Application, HomeScreen, TaskScreen, Probe, { stone: { reactNative: { baseUrl: 'myapp://app' } } }])

    navigation.navigate('/probe/3')
    await settle()

    expect(titles(screens)[1]).toBe('stone|3||')
    expect(screens.canGoBack()).toBe(true)

    const alone = await launch([Application, HomeScreen, TaskScreen, Probe, { stone: { reactNative: { baseUrl: 'myapp://app' } } }])
    expect(alone.screens.canGoBack()).toBe(false)
    expect(alone.screens.pop().path).toBe('/')
    expect(alone.screens.size()).toBe(1)
  })

  it('pushes the error page of an unknown route as a screen', async () => {
    const { screens, navigation } = await boot()

    navigation.navigate('myapp://nowhere')
    await settle()

    expect(paths(screens)).toEqual(['/', '/nowhere'])
    expect(titles(screens)[1]).toBeUndefined()
  })
})

describe('stone-js-mobile: a navigation source of your own', () => {
  const HEAD = `
import { Text, View } from 'react-native'
import { StoneApp, Configuration, defineConfig } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { ReactNative, NavigationSource } from '@stone-js/react-native-adapter'
import { UseReactNative, Page } from '@stone-js/use-react-native'

@Routing()
@ReactNative()
@UseReactNative()
@StoneApp({ name: 'my-app' })
export class Application {}

export const seen: { router?: any } = {}
export const mine = NavigationSource.create()

@Page('/')
export class Home {
  constructor ({ router }: any) { seen.router = router }
  head () { return { title: 'Home' } }
  render () { return <View><Text>home</Text></View> }
}

@Page('/next')
export class Next {
  head () { return { title: 'Next' } }
  render () { return <View><Text>next</Text></View> }
}

@Page('/other')
export class Other {
  head () { return { title: 'Other' } }
  render () { return <View><Text>other</Text></View> }
}
`

  const variants: Record<string, string> = {
    'a @Configuration': `
@Configuration()
export class Navigation { configure (blueprint: any) { blueprint.set('stone.reactNative.navigationSource', mine) } }
`,
    'a defineConfig': `
export const Navigation = defineConfig((blueprint: any) => { blueprint.set('stone.reactNative.navigationSource', mine) })
`,
    'a blueprint module': `
export const Navigation = { stone: { reactNative: { navigationSource: mine } } }
`
  }

  for (const [name, source] of Object.entries(variants)) {
    it(`reaches both the adapter and the router when it is set by ${name}`, async () => {
      const app = await runSnippet(HEAD + source, modules, { jsx: true })
      const { ScreenStack } = await import('@stone-js/use-react-native')
      const screens = ScreenStack.create()

      await stoneApp({
        modules: [app.Application, app.Home, app.Next, app.Other, app.Navigation, { stone: { useReactNative: { screenStack: screens } } }]
      }).run()

      app.seen.router.navigate('/next')
      await settle()
      app.mine.navigate('/other')
      await settle()

      expect(paths(screens)).toEqual(['/', '/next', '/other'])
    })
  }
})

describe('stone-js-mobile: a blank or error screen at launch', () => {
  it('logs the failure of a page and shows the error page as a screen, without rejecting run()', async () => {
    const block = codeUnder(SKILL, 'A blank or error screen', 'ts')[0]
    const source = `
import { Text, View } from 'react-native'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { ReactNative } from '@stone-js/react-native-adapter'
import { UseReactNative, Page } from '@stone-js/use-react-native'

${block.replace('@StoneApp(', '@Routing()\n@ReactNative()\n@UseReactNative()\n@StoneApp(')}
export class Application {}

export { logged }

@Page('/')
export class Home {
  handle (): never { throw new Error('db down') }
  head () { return { title: 'Home' } }
  render () { return <View><Text>home</Text></View> }
}
`
    const app = await runSnippet(source, modules, { jsx: true })
    const { screens } = await launch([app.Application, app.Home])

    expect(screens.size()).toBe(1)
    expect(screens.top().title).toBeUndefined()
    expect(app.logged).toHaveLength(1)
    expect(app.logged[0]).toContain('Rendering an error page for /: Error: db down')
  })
})

describe('stone-js-mobile: the entry file and Metro', () => {
  it('fails on a page with neither Buffer nor TextEncoder, and not with one of them', () => {
    const { Buffer: saved, TextEncoder: encoder } = globalThis

    try {
      ;(globalThis as any).Buffer = undefined
      expect(toBase64('x')).toBe('eA==')

      ;(globalThis as any).TextEncoder = undefined
      expect(() => toBase64('x')).toThrow('TextEncoder is not a constructor')
    } finally {
      globalThis.Buffer = saved
      globalThis.TextEncoder = encoder
    }
  })

  it('collects the modules under app/ when Metro starts, and not the ones that came after', () => {
    const root = mkdtempSync(join(tmpdir(), 'stone-metro-'))

    try {
      mkdirSync(join(root, 'app/sub'), { recursive: true })
      writeFileSync(join(root, 'app/Application.ts'), 'export class Application {}')
      writeFileSync(join(root, 'app/sub/Home.tsx'), 'export class Home {}')
      writeFileSync(join(root, 'app/Home.spec.ts'), 'export {}')
      writeFileSync(join(root, 'app/types.d.ts'), 'export {}')
      writeFileSync(join(root, 'app/data.json'), '{}')

      // The config of the skill is a CommonJS file: run it as one, with Expo's helper replaced.
      const [config] = codeUnder(SKILL, 'metro.config.js', 'js')
      const real = createRequire(import.meta.url)
      const start = (): any => {
        const exported: { exports: any } = { exports: undefined }
        const localRequire = (name: string): unknown => name === 'expo/metro-config' ? { getDefaultConfig: () => ({ resolver: {} }) } : real(name)
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        new Function('require', 'module', '__dirname', config)(localRequire, exported, root)
        return exported.exports
      }

      const said: string[] = []
      const log = console.log
      console.log = (...args: unknown[]) => { said.push(args.map(String).join(' ')) }

      try {
        expect(start()).toEqual({ resolver: {} })
        expect(said).toEqual(['[Stone.js] 2 modules collected'])

        const manifest = readFileSync(join(root, '.stone/modules.ts'), 'utf-8')
        expect(manifest).toContain('import * as module0 from "../app/Application"')
        expect(manifest).toContain('import * as module1 from "../app/sub/Home"')
        expect(manifest).not.toContain('spec')
        expect(manifest).not.toContain('types')
        expect(manifest).not.toContain('data')

        writeFileSync(join(root, 'app/NewScreen.tsx'), 'export class NewScreen {}')
        expect(readFileSync(join(root, '.stone/modules.ts'), 'utf-8')).not.toContain('NewScreen')

        said.length = 0
        start()
        expect(said).toEqual(['[Stone.js] 3 modules collected'])
        expect(readFileSync(join(root, '.stone/modules.ts'), 'utf-8')).toContain('NewScreen')
      } finally {
        console.log = log
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

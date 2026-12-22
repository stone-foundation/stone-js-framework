// @vitest-environment jsdom
import { createRequire } from 'node:module'
import { stoneApp } from '@stone-js/core'
import { codeUnder, runSnippet } from './skillSnippets'

/**
 * The browser side of `stone-js-react`: what a page, a layout and a link see once the first event is over.
 *
 * Each test mounts a real application in jsdom, clicks real links and reads the document. The application
 * is the one a project would write; the `Menu` of the skill's "Links" section is the skill's own code.
 */

const SKILL = 'stone-js-react/SKILL.md'
const SKILL_NAVIGATION = SKILL

/**
 * `@stone-js/use-react` has a `browser` entry that a default Vitest does not resolve (the skill says so).
 * The test names it, so the suite does not depend on the resolution conditions of the runner.
 */
const browserEntry = createRequire(import.meta.url).resolve('@stone-js/use-react').replace('index.js', 'browser.js')
const browserUseReact = async (): Promise<unknown> => await import(/* @vite-ignore */ browserEntry)

const tick = async (ms = 100): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

const APP = `
import { StoneApp, Provider } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Browser } from '@stone-js/browser-adapter'
import { UseReact, Page, PageLayout, ErrorPage, PageStatus, StoneLink, StoneOutlet, useEvent, useRoute, useData, useContainer } from '@stone-js/use-react'
import { Menu } from './menu'
import { useCurrentPath } from './current-path'

export const seen = { register: 0, boot: 0, containers: [] }

@Provider()
export class Counting {
  register () { seen.register++ }
  boot () { seen.boot++ }
}

@Routing()
@Browser()
@UseReact()
@StoneApp({ name: 'spa', logger: { level: 'warn' } })
export class Application {}

@PageLayout({ name: 'default' })
export class MainLayout {
  render (props) {
    const event = useEvent()
    const route = useRoute()
    const path = useCurrentPath()
    seen.containers.push(useContainer())
    return <div>
      <header id='layout' data-keys={Object.keys(props).join(',')}>event:{event.pathname} route:{route?.path} params:{JSON.stringify(route?.params)} path:{path}</header>
      <Menu />
      <StoneLink id='href-link' href='/home'>href</StoneLink>
      <StoneLink id='path-link' to='about'>path</StoneLink>
      <StoneLink id='own-aria' name='users.show' params={{ id: 1 }} aria-current='step'>own aria</StoneLink>
      <StoneLink id='ghost' name='nobody.knows'>ghost</StoneLink>
      <StoneOutlet>{props.children}</StoneOutlet>
    </div>
  }
}

@Page('/home', { name: 'home' })
export class Home {
  handle () { return { from: 'home' } }
  render (props) {
    const e = useEvent()
    return <p id='page'>home ctx:{e.pathname} prop:{props.event.pathname} ctxdata:{JSON.stringify(useData())} propdata:{JSON.stringify(props.data)}</p>
  }
}

@Page('/users/:id', { name: 'users.show' })
export class User {
  handle (event) { return { id: event.getParam('id') } }
  render (props) {
    const e = useEvent()
    return <p id='page'>user ctx:{e.pathname} prop:{props.event.pathname} ctxdata:{JSON.stringify(useData())} propdata:{JSON.stringify(props.data)} keys:{Object.keys(props).join(',')} <StoneLink id='next' name='users.show' params={{ id: Number(props.data.id) + 1 }}>next</StoneLink></p>
  }
}

@ErrorPage({ error: ['RouteNotFoundError'], layout: 'default' })
export class NotFound {
  @PageStatus(404)
  handle (error, event) { return { message: 'no page at ' + event.pathname } }
  render (props) { return <p id='page'>404:{props.statusCode}:{props.data?.message}</p> }
}
`

const text = (id: string): string | null | undefined => document.getElementById(id)?.textContent
const attr = (id: string, name: string): string | null | undefined => document.getElementById(id)?.getAttribute(name)

async function mount (): Promise<Record<string, any>> {
  document.body.innerHTML = '<div id="root"></div>'
  window.history.pushState({}, '', '/home')

  const [menu] = codeUnder(SKILL, 'Links', 'tsx')
  const modules = { '@stone-js/use-react': browserUseReact }
  const [currentPath] = codeUnder(SKILL_NAVIGATION, 'What a page and a layout see', 'tsx')
  const menuModule = await runSnippet(menu, modules, { jsx: true })
  const pathModule = await runSnippet(currentPath, modules, { jsx: true })
  const app = await runSnippet(APP, { ...modules, './menu': () => menuModule, './current-path': () => pathModule }, { jsx: true })

  await stoneApp({ modules: [app.Application, app.MainLayout, app.Home, app.User, app.NotFound, app.Counting] }).run()
  await tick(300)

  return app
}

async function click (id: string): Promise<void> {
  ;(document.getElementById(id) as HTMLElement).click()
  await tick(300)
}

/** Everything the console says while `body` runs, so a test can read a warning raised during a render. */
async function listening<T> (body: () => Promise<T>): Promise<{ result: T, said: string }> {
  const said: string[] = []
  const methods = ['warn', 'info', 'log', 'error'] as const
  const originals = methods.map((name) => console[name])
  methods.forEach((name) => { console[name] = (...args: unknown[]) => { said.push(args.map(String).join(' ')) } })

  try {
    return { result: await body(), said: said.join('\n') }
  } finally {
    methods.forEach((name, index) => { console[name] = originals[index] })
  }
}

describe('stone-js-react: what a page and a layout see after a navigation', () => {
  it('keeps the first event in the layout and in the page hooks, and gives the page fresh props', async () => {
    const { result: app, said } = await listening(mount)

    // First event: everything agrees, and a layout is given only its container and its children.
    expect(text('layout')).toBe('event:/home route:/home params:{} path:/home')
    expect(attr('layout', 'data-keys')).toBe('container,children,data-layout')
    expect(text('page')).toContain('home ctx:/home prop:/home ctxdata:{"from":"home"} propdata:{"from":"home"}')

    // `Menu` is the skill's code: a link by name, with parameters and a query, and an external one.
    expect(document.querySelector('nav a[href="/home"]')?.textContent).toBe('Home')
    expect(document.querySelector('nav a[href="/users/7?tab=posts"]')?.textContent).toBe('User 7')
    const external = document.querySelector('nav a[href="https://example.test/docs"]')
    expect(external?.getAttribute('rel')).toBe('noopener noreferrer')
    expect(external?.getAttribute('target')).toBe('_blank')

    // A path given as `to` is a path, not a route name, and a name no route has points nowhere and says so.
    expect(attr('path-link', 'href')).toBe('about')
    expect(attr('ghost', 'href')).toBe('#')
    expect(said).toContain("no route is named 'nobody.knows'")

    // The link given an `aria-current` of its own, and not current, has none: the link decides.
    expect(attr('own-aria', 'aria-current')).toBe(null)

    await click('own-aria')
    expect(window.location.pathname).toBe('/users/1')

    // The layout hook is stuck on the first event, `useRoute()` follows, and so do the page's own props.
    expect(text('layout')).toBe('event:/home route:/users/1 params:{"id":"1"} path:/users/1')
    expect(text('page')).toContain('user ctx:/home prop:/users/1')
    expect(text('page')).toContain('propdata:{"id":"1"}')
    // `useData()` is the first page's data: the page asked for its own and got `home`'s.
    expect(text('page')).toContain('ctxdata:{"from":"home"}')
    expect(text('page')).toContain('keys:event,container,data,statusCode,error')

    // A link by name is current on its own route, and not on the others.
    expect(attr('own-aria', 'class')).toBe('selected')
    expect(attr('own-aria', 'aria-current')).toBe('page')
    expect(document.querySelector('nav a[href="/home"]')?.getAttribute('class')).toBe('')
    // A link given by `href` compares with the first event, so it stays "selected" when it is not.
    expect(attr('href-link', 'class')).toBe('selected')
    expect(attr('href-link', 'aria-current')).toBe('page')

    // Two URLs of one route: the layout keeps the first params, the hook of the skill follows the location.
    await click('next')
    expect(window.location.pathname).toBe('/users/2')
    expect(text('page')).toContain('propdata:{"id":"2"}')
    expect(text('layout')).toContain('params:{"id":"1"}')
    expect(text('layout')).toContain('path:/users/2')

    ;(document.querySelector('nav a[href="/home"]') as HTMLElement).click()
    await tick(300)
    expect(window.location.pathname).toBe('/home')
    expect(text('layout')).toBe('event:/home route:/home params:{} path:/home')

    // Providers: `register` ran once, `boot` ran for each of the four events, and one container served them all.
    expect(app.seen.register).toBe(1)
    expect(app.seen.boot).toBe(4)
    expect(new Set(app.seen.containers).size).toBe(1)
  })

  it('renders an error page in the outlet when no route matches, and the layout stays', async () => {
    const { result: app } = await listening(mount)

    const { said } = await listening(async () => {
      window.history.pushState({}, '', '/nope')
      window.dispatchEvent(new PopStateEvent('popstate'))
      await tick(300)
    })

    expect(text('page')).toBe('404:404:no page at /nope')
    expect(text('layout')).toContain('event:/home')
    expect(text('layout')).toContain('path:/nope')
    expect(said).toContain('RouteNotFoundError')
    expect(app.seen.boot).toBe(2)
  })
})

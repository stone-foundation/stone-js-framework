import { createTestApp } from '@stone-js/testing'
import { resolveLazyComponent } from '@stone-js/use-react-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { codeUnder, runSnippet } from './skillSnippets'

/**
 * `stone-js-react`, server side: the pages, the head, the error pages and the guards of the skill are run
 * through a real application and a real HTTP event, and what the skill says of the HTML is asserted on it.
 *
 * The browser half (what a layout sees after a navigation) is in `skillRecipesViews.spec.ts`, the build half
 * (`index.html`, the entry files, the three render modes) is in `skillRecipesReactBuild.spec.ts`.
 */

const SKILL = 'stone-js-react/SKILL.md'
const TESTING = 'stone-js-react/references/testing-views.md'

const SHELL = '<!doctype html><html><head><meta charset="UTF-8"><title>Loading</title><!--app-head--></head><body><div id="root"><!--app-html--></div></body></html>'
const SHELL_WITH_LANG = SHELL.replace('<html>', '<html lang="en">')

const template = (htmlTemplateContent: string): any => ({ stone: { useReact: { htmlTemplateContent } } })

/** Boots the modules the way a test would, with a shell of the project's own, and asks for a page. */
async function render (modules: unknown[], url: string, options: { shell?: string, headers?: Record<string, string> } = {}): Promise<any> {
  const app = await createTestApp({ modules, envFile: false, blueprint: template(options.shell ?? SHELL) })

  return await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers: options.headers }))
}

const compile = async (heading: string, lang: 'ts' | 'tsx' | 'js' | 'jsx' = 'tsx', index = 0): Promise<Record<string, any>> =>
  await runSnippet(codeUnder(SKILL, heading, lang)[index], {}, { jsx: lang === 'tsx' || lang === 'jsx' })

/** A page the skill does not have, for what a test needs around the skill's own code. */
const AROUND = `
import { JSX } from 'react'
import { Page, PageLayout, StoneOutlet, PageLayoutRenderContext } from '@stone-js/use-react'

@PageLayout({ name: 'default' })
export class PlainLayout {
  render ({ children }: PageLayoutRenderContext): JSX.Element { return <main><StoneOutlet>{children}</StoneOutlet></main> }
}

@Page('/plain', { name: 'plain', layout: 'site' })
export class PlainPage { render (): JSX.Element { return <p>plain</p> } }

@Page('/boom', { name: 'boom' })
export class BoomPage {
  handle (): never { throw new Error('db down') }
  render (): JSX.Element { return <p>never</p> }
}
`

describe('stone-js-react: pages and layouts, in both paradigms', () => {
  it('renders a page by decorator and the same page by define*', async () => {
    const decorated = await compile('The application class', 'ts')
    const pages = await compile('Pages and layouts')
    const imperativeApp = await compile('The application class', 'js')
    const imperativePages = await compile('Pages and layouts', 'jsx')

    const withDecorators = [decorated.Application, pages.MainLayout, pages.ShowUserPage, pages.HomePage]
    const withDefine = [imperativeApp.Application, imperativePages.MainLayoutBlueprint, imperativePages.ShowUserPageBlueprint, imperativePages.HomePageBlueprint]

    const first = await render(withDecorators, '/users/7')
    const second = await render(withDefine, '/users/7')

    expect(first.statusCode).toBe(200)
    expect(first.html()).toContain('<h1>User <!-- -->7</h1>')
    // The layout wraps the page, and its link is built from the route name.
    expect(first.html()).toContain('<nav><a href="/" class="">Home</a></nav>')
    expect(first.html()).toContain('data-stone-outlet="true"')
    expect(second.html()).toBe(first.html())

    expect((await render(withDecorators, '/')).html()).toContain('<h1>Home</h1>')
    expect((await render(withDefine, '/')).html()).toContain('<h1>Home</h1>')
  })

  it('runs the test the skill shows, against the same pages', async () => {
    const app = await compile('The application class', 'ts')
    const head = await compile('The head and the SEO contract')
    const around = await runSnippet(AROUND, {}, { jsx: true })
    const modules = [app.Application, head.SiteLayout, head.AboutPage, around.PlainLayout]

    const pending: Array<Promise<void>> = []
    const [shown] = codeUnder(TESTING, 'Server-rendered pages', 'ts')
    await runSnippet(shown, {
      '@stone-js/testing': () => ({
        createTestApp: async () => await createTestApp({ modules, envFile: false, blueprint: template(SHELL) })
      })
    }, { globals: { it: (_name: string, body: () => Promise<void>) => { pending.push(body()) } } })

    expect(pending).toHaveLength(1)
    await Promise.all(pending)
  })
})

describe('stone-js-react: the head and the SEO contract', () => {
  it('writes the title, the description, the links and the html attributes, the page over the layout', async () => {
    const app = await compile('The application class', 'ts')
    const head = await compile('The head and the SEO contract')
    const around = await runSnippet(AROUND, {}, { jsx: true })
    const modules = [app.Application, head.SiteLayout, head.AboutPage, around.PlainLayout, around.PlainPage]

    const html: string = (await render(modules, '/about')).html()

    expect(html).toContain('<title>About | Site</title>')
    expect(html).toContain('<meta name="description" content="Default description">')
    expect(html).toContain('<meta property="og:site_name" content="Site">')
    expect(html).toContain('<link rel="canonical" href="https://example.test/about">')
    expect(html).toContain('<link rel="alternate" hreflang="fr" href="https://example.test/fr/about">')
    expect(html).toContain('<html lang="fr">')
    expect(html).toContain('<script id="__STONE_SNAPSHOT__" type="application/json">')

    // A page with no title keeps the shell's own, and the layout's template has nothing to apply to.
    const plain: string = (await render(modules, '/plain')).html()
    expect(plain).toContain('<title>Loading</title>')
    expect(plain).not.toContain('| Site')
    expect(plain).toContain('<meta name="description" content="Default description">')
  })

  it('doubles the lang attribute when the shell already has one', async () => {
    const app = await compile('The application class', 'ts')
    const head = await compile('The head and the SEO contract')
    const modules = [app.Application, head.SiteLayout, head.AboutPage]

    const html: string = (await render(modules, '/about', { shell: SHELL_WITH_LANG })).html()
    const tag = /<html[^>]*>/.exec(html)?.[0] ?? ''

    expect(tag.match(/lang=/g)).toHaveLength(2)
  })

  it('writes a minimal shell, with a warning, when the project gave none', async () => {
    const app = await compile('The application class', 'ts')
    const pages = await compile('Pages and layouts')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const client = await createTestApp({ modules: [app.Application, pages.MainLayout, pages.HomePage], envFile: false })
      const html: string = (await client.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))).html()

      expect(html).toContain('<html lang="en">')
      expect(html).toContain('<title></title>')
      expect(warn.mock.calls.flat().join('\n')).toContain('No `stone.useReact.htmlTemplateContent` was configured')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('stone-js-react: error pages and guards', () => {
  const quiet = (): ReturnType<typeof vi.spyOn> => vi.spyOn(console, 'error').mockImplementation(() => {})

  it('matches an error page by the name of the error, and keeps its own head and status', async () => {
    const app = await compile('The application class', 'ts')
    const errors = await compile('Error pages and guards', 'tsx', 0)
    const around = await runSnippet(AROUND, {}, { jsx: true })
    const modules = [app.Application, around.PlainLayout, around.BoomPage, errors.NotFoundPage, errors.FailurePage]
    const spy = quiet()

    try {
      const missing = await render(modules, '/nowhere')
      expect(missing.statusCode).toBe(404)
      expect(missing.html()).toContain('<title>Not found</title>')
      expect(missing.html()).toContain('404<!-- -->: <!-- -->No page at /nowhere')
      // The page asked for the layout named `default`, and has it.
      expect(missing.html()).toContain('<main>')

      const boom = await render(modules, '/boom')
      expect(boom.statusCode).toBe(500)
      expect(boom.html()).toContain('failed <!-- -->500<!-- --> <!-- -->db down')
      // No `layout` on this error page: no layout.
      expect(boom.html()).not.toContain('<main>')
    } finally {
      spy.mockRestore()
    }
  })

  it('does not send a missing route to the page declared for "default"', async () => {
    const app = await compile('The application class', 'ts')
    const errors = await compile('Error pages and guards', 'tsx', 0)
    const spy = quiet()

    try {
      const missing = await render([app.Application, errors.FailurePage], '/nowhere')

      expect(missing.statusCode).toBe(404)
      expect(missing.html()).toContain('An error occured')
      expect(missing.html()).toContain('<title>Loading</title>')
      expect(missing.html()).not.toContain('failed')
    } finally {
      spy.mockRestore()
    }
  })

  it('turns a guard that throws into the page that names its error, and a guard that redirects into a 302', async () => {
    const app = await compile('The application class', 'ts')
    const guards = await compile('Error pages and guards', 'tsx', 1)
    const modules = [app.Application, guards.AccountPage, guards.BillingPage, guards.DeniedPage]
    const spy = quiet()

    try {
      const denied = await render(modules, '/account')
      expect(denied.statusCode).toBe(401)
      expect(denied.html()).toContain('denied <!-- -->401<!-- --> <!-- -->sign in first')

      const allowed = await render(modules, '/account', { headers: { 'x-session': '1' } })
      expect(allowed.statusCode).toBe(200)
      expect(allowed.html()).toContain('<p>account</p>')

      const redirected = await render(modules, '/billing')
      expect(redirected.statusCode).toBe(302)
      expect(redirected.getHeader('location')).toBe('/login')

      expect((await render(modules, '/billing', { headers: { 'x-session': '1' } })).statusCode).toBe(200)
    } finally {
      spy.mockRestore()
    }
  })
})

describe('stone-js-react: lazy pages and stale chunks', () => {
  it('does not retry a chunk that failed to load, and does not remember the failure either', async () => {
    let calls = 0
    const component = class Lazy { render (): null { return null } }
    const meta = {
      lazy: true,
      isClass: true,
      module: async () => {
        calls += 1
        if (calls === 1) { throw new TypeError('Failed to fetch dynamically imported module') }
        return component
      }
    }

    await expect(resolveLazyComponent(meta as any)).rejects.toThrow('Failed to fetch dynamically imported module')
    expect(calls).toBe(1)

    // The next navigation asks again: nothing in the framework keeps the failure.
    expect((await resolveLazyComponent(meta as any))?.module).toBe(component)
    expect(calls).toBe(2)
  })

  it('reloads once for a stale chunk and lets the second failure through', async () => {
    const store = new Map<string, string>()
    const listeners: Record<string, (event: { preventDefault: () => void }) => void> = {}
    const timers: Array<() => void> = []
    const reload = vi.fn()
    const window = {
      location: { reload },
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value) },
        removeItem: (key: string) => { store.delete(key) }
      },
      addEventListener: (name: string, listener: (event: { preventDefault: () => void }) => void) => { listeners[name] = listener },
      setTimeout: (callback: () => void) => { timers.push(callback) }
    }

    await runSnippet(codeUnder(SKILL, 'Lazy pages and stale chunks', 'ts')[0], {}, { globals: { window } })

    const first = { preventDefault: vi.fn() }
    listeners['vite:preloadError'](first)
    expect(first.preventDefault).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledOnce()

    // The page came back and failed again before ten seconds: no reload, the error is not swallowed.
    const second = { preventDefault: vi.fn() }
    listeners['vite:preloadError'](second)
    expect(second.preventDefault).not.toHaveBeenCalled()
    expect(reload).toHaveBeenCalledOnce()

    // Ten seconds later the flag is gone, so a later deployment is covered too.
    timers.forEach((callback) => { callback() })
    const third = { preventDefault: vi.fn() }
    listeners['vite:preloadError'](third)
    expect(third.preventDefault).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

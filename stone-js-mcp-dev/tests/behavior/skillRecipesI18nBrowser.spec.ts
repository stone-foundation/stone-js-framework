// @vitest-environment jsdom
import { createRequire } from 'node:module'
import { stoneApp } from '@stone-js/core'
import { loadTranslations } from '@stone-js/i18n'
import { codeUnder, runSnippet, skillBlocks } from './skillSnippets'

/**
 * The browser side of `stone-js-i18n`: a localized page and the layout of the skill, mounted in jsdom, with
 * real links clicked between `/fr/about` and `/en/about`.
 *
 * The layout is the skill's own code, and so is the `useCurrentPath` hook it imports (from `stone-js-react`).
 * The application around them is the "language in the path" one with the browser adapter instead of the HTTP one.
 */

const SKILL = 'stone-js-i18n/SKILL.md'
const REACT = 'stone-js-react/SKILL.md'

/** `@stone-js/use-react` has a `browser` entry that a default Vitest does not resolve: the test names it. */
const browserEntry = createRequire(import.meta.url).resolve('@stone-js/use-react').replace('index.js', 'browser.js')
const modules = { '@stone-js/use-react': async () => await import(/* @vite-ignore */ browserEntry) }

const tick = async (ms = 300): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

/** The catalogs the skill shows, in the shape the build hands the module. */
function catalogs (): Record<string, any> {
  const [block] = skillBlocks(SKILL).filter((candidate) => candidate.lang === '' && candidate.heading === 'Catalogs')
  const files: Record<string, unknown> = {}

  for (const line of block.code.split('\n')) {
    const file = /^app(\/i18n\/\S+)\s+(\{.*\})$/.exec(line)
    if (file !== null) { files[`/app${file[1]}`] = { default: JSON.parse(file[2]) } }
  }

  return loadTranslations(files as any)
}

const APPLICATION = codeUnder(SKILL, 'A language in the path', 'ts')[0]
  .replace("import { NodeHttp } from '@stone-js/node-http-adapter'", "import { Browser } from '@stone-js/browser-adapter'\nimport { UseReact, Page, useService } from '@stone-js/use-react'")
  .replace('@NodeHttp()', '@Browser()\n@UseReact()')
  .replace("param: 'locale' }", `param: 'locale', resources: ${JSON.stringify(catalogs())} }`) + `
@Page('/about', { name: 'about' })
export class About {
  render () {
    const i18n = useService<any>('i18n')
    return <p id='page'>{i18n.t('hello', { name: 'Ada' })}</p>
  }
}
`

/** Mounts the application at `/fr/about` with the layout of the skill, optionally edited to also show what it warns about. */
async function mount (edit: (layout: string) => string = (layout) => layout): Promise<void> {
  document.body.innerHTML = '<div id="root"></div>'
  window.history.pushState({}, '', '/fr/about')

  const path = await runSnippet(codeUnder(REACT, 'What a page and a layout see', 'tsx')[0], modules, { jsx: true })
  const layout = await runSnippet(edit(codeUnder(SKILL, 'In the browser', 'tsx')[0]), { ...modules, './useCurrentPath': () => path }, { jsx: true })
  const app = await runSnippet(APPLICATION, modules, { jsx: true })

  await stoneApp({ modules: [app.Application, layout.MainLayout, app.About] }).run()
  await tick()
}

const header = (): string | null | undefined => document.querySelector('header')?.textContent
const page = (): string | null | undefined => document.getElementById('page')?.textContent

/** The switch of the layout is the only link of the document. */
async function switchLanguage (): Promise<void> {
  ;(document.querySelector('a') as HTMLElement).click()
  await tick()
}

describe('stone-js-i18n: in the browser', () => {
  it('keeps the page and the layout in the language of the path through two navigations', async () => {
    await mount()

    expect(window.location.pathname).toBe('/fr/about')
    expect(header()).toBe('Bonjour Ada !')
    expect(page()).toBe('Bonjour Ada !')
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/en/about')

    await switchLanguage()

    expect(window.location.pathname).toBe('/en/about')
    expect(header()).toBe('Hello Ada!')
    expect(page()).toBe('Hello Ada!')

    await switchLanguage()

    expect(window.location.pathname).toBe('/fr/about')
    expect(header()).toBe('Bonjour Ada !')
    expect(page()).toBe('Bonjour Ada !')
  })

  it('shows that the locale and the route parameter read in a layout are one navigation behind', async () => {
    await mount((layout) => layout
      .replace('import { PageLayout,', 'import { useRoute, PageLayout,')
      .replace('</header>', "</header><i id='raw'>{i18n.locale}/{String(useRoute()?.params?.locale)}</i>"))
    const raw = (): string | null | undefined => document.getElementById('raw')?.textContent

    expect(raw()).toBe('fr/fr')

    await switchLanguage()

    expect(window.location.pathname).toBe('/en/about')
    expect(header()).toBe('Hello Ada!')
    expect(raw()).toBe('fr/fr')

    await switchLanguage()

    expect(header()).toBe('Bonjour Ada !')
    expect(raw()).toBe('en/en')
  })
})

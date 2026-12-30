// @vitest-environment node
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { isDeclarative } from '@stone-js/cli'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const root = vi.hoisted(() => ({ dir: '' }))

vi.mock('@stone-js/filesystem', async (mod) => ({
  ...(await mod<any>()),
  basePath: (...paths: string[]) => [root.dir, ...paths].join('/'),
  buildPath: (...paths: string[]) => [root.dir, '.stone', ...paths].join('/'),
  distPath: (...paths: string[]) => [root.dir, 'dist', ...paths].join('/')
}))

// What the CLI decides is not under test, how often it is asked is. It reads and parses the files of the
// project each time, so the answer, which is the same for the whole project, is worth asking once.
vi.mock('@stone-js/cli', async (mod) => ({
  ...(await mod<any>()),
  isLazyViews: vi.fn(() => true),
  isDeclarative: vi.fn(() => true),
  isTypescriptApp: vi.fn(() => false)
}))

/** The views a lazy build indexed: real files, real classes carrying the metadata a decorator leaves. */
const VIEWS = `
const metadata = Symbol.metadata ?? Symbol.for('Symbol.metadata')
const page = (path) => { const View = class {}; View[metadata] = { [Symbol.for('ReactPage')]: { path, handler: {} } }; return View }
const route = (path) => ({ stone: { router: { definitions: [{ path, handler: {} }] } } })
export const declarative = {
  'app/Home.tsx': { Home: page('/'), About: page('/about') },
  'app/Blog.tsx': { Blog: page('/blog') },
  'app/Helpers.tsx': { Helper: class {} }
}
export const imperative = {
  'app/Home.tsx': { Home: route('/'), About: route('/about') },
  'app/Blog.tsx': { Blog: route('/blog') }
}
export const views = process.env.STONE_TEST_VIEWS === 'imperative' ? imperative : process.env.STONE_TEST_VIEWS === 'none' ? {} : declarative
`

describe('GenerateLazyPageMiddleware asks whether the project is declarative once', () => {
  beforeEach(() => {
    root.dir = mkdtempSync(join(tmpdir(), 'stone-lazy-'))
    mkdirSync(join(root.dir, '.stone', 'tmp'), { recursive: true })
    writeFileSync(join(root.dir, '.stone', 'tmp', 'viewsIndex.mjs'), VIEWS)
    vi.mocked(isDeclarative).mockClear()
  })

  afterEach(() => {
    vi.mocked(isDeclarative).mockReturnValue(true)
    vi.unstubAllEnvs()
    rmSync(root.dir, { recursive: true, force: true })
  })

  async function run (views: 'declarative' | 'imperative' | 'none'): Promise<string> {
    // The module under test imports the index by its path, so every run needs a fresh import of it.
    vi.stubEnv('STONE_TEST_VIEWS', views)
    vi.resetModules()
    const { GenerateLazyPageMiddleware } = await import('../../src/cli/ReactBuildMiddleware')
    const context: any = { blueprint: Config.create(), event: {}, commandOutput: { info: vi.fn() } }

    await GenerateLazyPageMiddleware(context, async (c: any) => c.blueprint)

    return readFileSync(join(root.dir, '.stone', 'tmp', 'pages.mjs'), 'utf-8')
  }

  it('once for the whole project, however many views and exports it has, and still reads every page', async () => {
    // The verdict does not depend on the view or the export, and used to be asked once per export:
    // here four, each of them reading and parsing every file of the application.
    const pages = await run('declarative')

    expect(vi.mocked(isDeclarative)).toHaveBeenCalledTimes(1)
    for (const path of ['"/"', '"/about"', '"/blog"']) { expect(pages).toContain(`"path": ${path}`) }
    expect(pages).toContain("modules['app/Home.tsx']().then(v => v.About)")
  })

  it('once for an imperative project too, which reads its pages from their blueprints', async () => {
    vi.mocked(isDeclarative).mockReturnValue(false)

    const pages = await run('imperative')

    expect(vi.mocked(isDeclarative)).toHaveBeenCalledTimes(1)
    for (const path of ['"/"', '"/about"', '"/blog"']) { expect(pages).toContain(`"path": ${path}`) }
  })

  it('not at all when there is no view to read', async () => {
    await run('none')

    expect(vi.mocked(isDeclarative)).not.toHaveBeenCalled()
  })
})

import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * A page has to show up in the browser when the views are lazy, which is what a build does as soon
 * as the router is used, whichever way the page was written.
 *
 * Each case builds a real (tiny) application with the real CLI, then runs the client it produced in
 * a DOM and reads what is on the screen. Nothing the build writes is inspected as text: a page that
 * does not render is the whole defect, and the generated code that fails to produce it can be
 * written a hundred ways.
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.resolve(here, '../..')

/** A healthy build takes a few seconds; the machine running the suite may be busy. */
const CLI_DEADLINE_MS = 90_000

const directories: string[] = []

afterEach(() => {
  vi.unstubAllGlobals()
  while (directories.length > 0) {
    rmSync(directories.pop() as string, { recursive: true, force: true })
  }
})

/**
 * Where a dependency of this package really lives, so the throwaway project can link to it.
 *
 * @param name - The package name.
 * @returns The package directory, symlinks resolved.
 */
function packageDirectory (name: string): string {
  return realpathSync(path.join(packageRoot, 'node_modules', name))
}

/**
 * Create a client-side application in a throwaway directory.
 *
 * Nothing is installed: `node_modules` links to the workspace packages, so the build runs with the
 * code under test and without a network. The directory is inside this package, not in the system
 * temporary directory, because the test runner only loads files under its own root and the test
 * loads the client the build produces.
 *
 * @param files - The application's own files, by path.
 * @returns The project directory.
 */
function createApplication (files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(path.join(here, '.lazy-pages-')))
  directories.push(dir)

  const project: Record<string, string> = {
    'package.json': JSON.stringify({
      name: 'lazy-pages-fixture',
      private: true,
      type: 'module',
      dependencies: { '@stone-js/core': '*', '@stone-js/use-react': '*', react: '*', 'react-dom': '*' }
    }),
    'stone.config.mjs': [
      "import { defineBuilderConfig } from '@stone-js/cli'",
      "export default defineBuilderConfig({ rendering: 'csr' })",
      ''
    ].join('\n'),
    'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', jsx: 'react-jsx' } }),
    ...files
  }

  for (const [file, content] of Object.entries(project)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), content, 'utf-8')
  }

  const modules = path.join(dir, 'node_modules')
  mkdirSync(path.join(modules, '@stone-js'), { recursive: true })
  mkdirSync(path.join(modules, '@babel'), { recursive: true })

  const link = (name: string, target: string): void => symlinkSync(target, path.join(modules, name), 'dir')

  link('@stone-js/cli', packageDirectory('@stone-js/cli'))
  link('@stone-js/core', packageDirectory('@stone-js/core'))
  link('@stone-js/router', packageDirectory('@stone-js/router'))
  link('@stone-js/use-react', packageRoot)
  link('@stone-js/browser-adapter', packageDirectory('@stone-js/browser-adapter'))
  link('react', packageDirectory('react'))
  link('react-dom', packageDirectory('react-dom'))

  // Babel resolves the plugins the build names from the project, as a real install would provide.
  const babel = path.join(packageRoot, 'node_modules', '@babel')
  readdirSync(babel).forEach((name) => link(`@babel/${name}`, realpathSync(path.join(babel, name))))

  return dir
}

/**
 * Build the application with the CLI of this checkout.
 *
 * @param cwd - The project directory.
 * @returns The status and the output.
 */
async function build (cwd: string): Promise<{ code: number | null, output: string }> {
  const bin = path.join(packageDirectory('@stone-js/cli'), 'bin', 'stone.mjs')
  // The test runner's own settings (NODE_ENV=test, VITEST_*) are not the CLI's business.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_ENV' && !key.startsWith('VITEST'))),
    FORCE_COLOR: '0',
    NO_COLOR: '1'
  }

  return await new Promise((resolve) => {
    let output = ''
    const child = spawn(process.execPath, [bin, 'build'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (chunk) => { output += String(chunk) })
    child.stderr.on('data', (chunk) => { output += String(chunk) })
    const deadline = setTimeout(() => child.kill('SIGKILL'), CLI_DEADLINE_MS)
    child.once('exit', (code) => { clearTimeout(deadline); resolve({ code, output }) })
  })
}

/**
 * Build the application, run its client in the DOM at `/`, and read the screen once it settles.
 *
 * @param dir - The project directory.
 * @param expected - What the visitor waits to see.
 * @returns What the page shows, as markup.
 */
async function visit (dir: string, expected: string): Promise<string> {
  const outcome = await build(dir)

  expect(outcome.code, `the build did not succeed, so nothing was tested:\n${outcome.output}`).toBe(0)
  expect(outcome.output, 'the views were not lazy, so nothing was tested').toContain('Generating lazy pages')

  const assets = path.join(dir, 'dist', 'assets')
  const entry = readdirSync(assets).find((file) => /^index-.*\.js$/.test(file)) as string

  // The bundle preloads its chunks with `fetch`, from the origin the page was served from. There is
  // no server here, and the files are the ones just built: answering that request is all it needs.
  vi.stubGlobal('fetch', async () => new Response(''))
  document.body.innerHTML = '<div id="root"></div>'
  window.history.replaceState({}, '', '/')

  await import(/* @vite-ignore */ path.join(assets, entry))

  const deadline = Date.now() + 10_000
  while (!document.body.innerHTML.includes(expected) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return document.body.innerHTML
}

/** The deadline of a case: a build, then a screen. */
const CASE_DEADLINE_MS = CLI_DEADLINE_MS + 30_000

describe('a lazy application, once its client is loaded', () => {
  it('shows a page written with define*, inside its layout', async () => {
    const screen = await visit(createApplication({
      'app/Application.ts': [
        "import { routerBlueprint } from '@stone-js/router'",
        "import { defineStoneReactApp } from '@stone-js/use-react'",
        "import { browserAdapterBlueprint } from '@stone-js/browser-adapter'",
        '',
        "export const Application = defineStoneReactApp({ name: 'LazyPagesFixture' }, [routerBlueprint, browserAdapterBlueprint])",
        ''
      ].join('\n'),
      'app/layouts/ShellLayout.tsx': [
        "import { definePageLayout } from '@stone-js/use-react'",
        '',
        'export const ShellLayout = () => ({',
        "  render: ({ children }: any) => <div className='shell'><header>layout-header</header>{children}</div>",
        '})',
        '',
        "export const ShellLayoutBlueprint = definePageLayout(ShellLayout, { name: 'shell' })",
        ''
      ].join('\n'),
      'app/pages/HomePage.tsx': [
        "import { definePage } from '@stone-js/use-react'",
        '',
        'export const HomePage = () => ({',
        "  handle: () => ({ message: 'Hello from the imperative page' }),",
        '  render: ({ data }: any) => <main>{data.message}</main>',
        '})',
        '',
        "export const HomePageBlueprint = definePage(HomePage, { path: '/', layout: 'shell' })",
        ''
      ].join('\n')
    }), 'imperative page')

    expect(screen, `the page is not on screen:\n${screen}`).toContain('Hello from the imperative page')
    expect(screen, `the page is on screen but its layout is not:\n${screen}`).toContain('layout-header')
  }, CASE_DEADLINE_MS)

  it('shows a page written with decorators, inside its layout', async () => {
    const screen = await visit(createApplication({
      'app/Application.ts': [
        "import { StoneApp } from '@stone-js/core'",
        "import { Routing } from '@stone-js/router'",
        "import { UseReact } from '@stone-js/use-react'",
        "import { Browser } from '@stone-js/browser-adapter'",
        '',
        '@Routing()',
        '@Browser()',
        '@UseReact()',
        "@StoneApp({ name: 'LazyPagesFixture' })",
        'export class Application {}',
        ''
      ].join('\n'),
      'app/layouts/ShellLayout.tsx': [
        "import { PageLayout } from '@stone-js/use-react'",
        '',
        "@PageLayout({ name: 'shell' })",
        'export class ShellLayout {',
        "  render ({ children }: any) { return <div className='shell'><header>layout-header</header>{children}</div> }",
        '}',
        ''
      ].join('\n'),
      'app/pages/HomePage.tsx': [
        "import { Page } from '@stone-js/use-react'",
        '',
        "@Page('/', { layout: 'shell' })",
        'export class HomePage {',
        "  handle () { return { message: 'Hello from the declarative page' } }",
        '  render ({ data }: any) { return <main>{data.message}</main> }',
        '}',
        ''
      ].join('\n')
    }), 'declarative page')

    expect(screen, `the page is not on screen:\n${screen}`).toContain('Hello from the declarative page')
    expect(screen, `the page is on screen but its layout is not:\n${screen}`).toContain('layout-header')
  }, CASE_DEADLINE_MS)
})

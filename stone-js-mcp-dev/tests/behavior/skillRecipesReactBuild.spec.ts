import { join } from 'node:path'
import { existsSync, mkdirSync, readdirSync, rmSync, cpSync, writeFileSync } from 'node:fs'
import { skillBlocks, codeUnder } from './skillSnippets'
import { VITEST, build, cleanup, exec, read, serve, writeProject, type Files } from './skillBuilds'

/**
 * `stone-js-react`, build half: a project is written from the skill's own files, built with the CLI in each
 * render mode, and what the reference says of `index.html`, the entry files, `<!--env-js-->` and the failures
 * is read from `dist/`, from the running server and from the build's own error.
 *
 * It is slow (a build is a few seconds) and it writes outside the repository, under the system temporary
 * directory, on purpose: a file server refuses a path that has a dot-prefixed folder in it, and a worktree
 * lives under `.claude/`.
 */

const SKILL = 'stone-js-react/SKILL.md'
const REFERENCE = 'stone-js-react/references/build-and-html.md'
const TESTING = 'stone-js-react/references/testing-views.md'

afterAll(cleanup)

const block = (path: string, heading: string, lang: string, index = 0): string =>
  skillBlocks(path).filter((candidate) => candidate.lang === lang && candidate.heading.includes(heading))[index].code

/** A project the CLI can build: the files of the skill, a `package.json` that declares the renderer, and `node_modules`. */
function project (changes: Files = {}): string {
  return writeProject({
    'package.json': JSON.stringify({
      name: 'recipe',
      private: true,
      type: 'module',
      version: '0.0.0',
      imports: JSON.parse(block(REFERENCE, 'client.ts and server.ts', 'json')).imports,
      dependencies: {
        react: '*',
        'react-dom': '*',
        '@stone-js/core': '*',
        '@stone-js/router': '*',
        '@stone-js/use-react': '*',
        '@stone-js/browser-adapter': '*',
        '@stone-js/node-http-adapter': '*'
      },
      devDependencies: { '@stone-js/cli': '*' }
    }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, skipLibCheck: true, noEmit: true },
      include: ['app']
    }),
    'stone.config.mjs': block(REFERENCE, 'Public environment', 'js'),
    '.env.public': 'PUBLIC_API_URL=https://api.example.test\n',
    'index.html': block(REFERENCE, 'index.html', 'html'),
    'client.ts': block(REFERENCE, 'client.ts and server.ts', 'ts', 0),
    'server.ts': block(REFERENCE, 'client.ts and server.ts', 'ts', 1),
    'assets/css/index.css': 'body { margin: 0 }\n',
    'public/robots.txt': 'User-agent: *\n',
    'support/staleChunkGuard.ts': codeUnder(SKILL, 'Lazy pages and stale chunks', 'ts')[0],
    'app/Application.ts': codeUnder(SKILL, 'The application class', 'ts')[0],
    'app/pages.tsx': codeUnder(SKILL, 'Pages and layouts', 'tsx')[0],
    'app/head.tsx': codeUnder(SKILL, 'The head and the SEO contract', 'tsx')[0],
    'app/errors.tsx': codeUnder(SKILL, 'Error pages and guards', 'tsx')[0],
    ...changes
  })
}

describe('stone-js-react: the build', () => {
  it('builds SSG, which is SSR plus the pre-rendered routes, and serves it', async () => {
    const root = project()
    const result = await build(root, '--ssg')

    expect(result.output).toContain('React application built successfully')
    expect(result.ok).toBe(true)
    expect(result.output).toContain('Mode  SSG')
    expect(result.output).toMatch(/Pre-rendered \d+ route\(s\) to static HTML/)

    // The markers of index.html.
    const html = read(root, 'dist/index.html')
    expect(html).toContain('<script type="module" crossorigin src="/assets/index-')
    expect(html).toContain('<link rel="stylesheet"')
    expect(html).toContain('<script src="/env/environments.js"></script>')
    expect(html).toContain('<title>Loading</title>')
    expect(html).toContain('<!--app-head-->')
    expect(html).toContain('<!--app-html-->')
    expect(html).not.toMatch(/<!--(main-js|main-css|env-js)-->/)

    // The public environment, and the public folder.
    expect(read(root, 'dist/env/environments.js')).toContain('PUBLIC_API_URL')
    expect(existsSync(join(root, 'dist/robots.txt'))).toBe(true)

    // The pre-rendered pages: the static routes only, with their head.
    const about = read(root, 'dist/about/index.html')
    expect(about).toContain('<title>About | Site</title>')
    expect(about).toContain('<html lang="fr">')
    expect(about).toContain('<script src="/env/environments.js"></script>')
    expect(existsSync(join(root, 'dist/users'))).toBe(false)

    // The client entry is the project's own, and its `#alias` import is in the bundle.
    const assets = readdirSync(join(root, 'dist/assets')).filter((name) => name.startsWith('index-') && name.endsWith('.js'))
    expect(assets.map((name) => read(root, `dist/assets/${name}`)).join('')).toContain('stone:reloaded-for-stale-chunk')

    // The server entry is the project's own too, and the server serves what it built.
    const server = await serve(root, 'dist/server.mjs')
    expect(server.printed()).toContain('site starting')

    const page = await fetch(`${server.origin}/about`)
    const served = await page.text()
    expect(page.status).toBe(200)
    expect(served).toContain('<title>About | Site</title>')
    expect(served).toContain('<script src="/env/environments.js"></script>')
    expect(served).toContain('__STONE_SNAPSHOT__')

    const user = await (await fetch(`${server.origin}/users/42`)).text()
    expect(user).toContain('<h1>User <!-- -->42</h1>')

    const env = await fetch(`${server.origin}/env/environments.js`)
    expect(env.status).toBe(200)
    expect(env.headers.get('content-type')).toContain('javascript')
    expect((await fetch(`${server.origin}/robots.txt`)).status).toBe(200)

    const missing = await fetch(`${server.origin}/nowhere`)
    expect(missing.status).toBe(404)
    expect(await missing.text()).toContain('No page at /nowhere')
  }, 240_000)

  it('builds CSR without a server', async () => {
    const root = project()
    const result = await build(root, '--rendering', 'csr')

    expect(result.ok).toBe(true)
    expect(result.output).toContain('Mode  CSR')
    expect(existsSync(join(root, 'dist/index.html'))).toBe(true)
    expect(existsSync(join(root, 'dist/server.mjs'))).toBe(false)
  }, 180_000)

  it('removes the env marker when no default public environment is declared', async () => {
    const root = project({ 'stone.config.mjs': "import { defineBuilderConfig } from '@stone-js/cli'\nexport default defineBuilderConfig({})\n", '.env.public': '' })
    rmSync(join(root, '.env.public'))
    const result = await build(root, '--rendering', 'csr')

    expect(result.ok).toBe(true)
    expect(read(root, 'dist/index.html')).not.toContain('env-js')
    expect(existsSync(join(root, 'dist/env/environments.js'))).toBe(false)
  }, 180_000)

  it('keeps a backtick, a backslash and a placeholder of index.html as written, in the template the server keeps', async () => {
    const note = '<!-- run `npm run build`, C:\\Users\\site, total: ${1 + 1} -->'
    const html = block(REFERENCE, 'index.html', 'html').replace('<title>Loading</title>', `<title>Loading</title>\n    ${note}`)
    const root = project({ 'index.html': html })
    const result = await build(root, '--ssr')

    expect(result.ok).toBe(true)

    const server = await serve(root, 'dist/server.mjs')
    const served = await (await fetch(`${server.origin}/about`)).text()

    expect(served).toContain(note)
    expect(served).not.toContain('total: 2')
  }, 240_000)

  it('cannot resolve a relative import of client.ts, which is copied to .stone/tmp', async () => {
    const client = block(REFERENCE, 'client.ts and server.ts', 'ts', 0).replace("'#stale-chunk-guard'", "'./support/staleChunkGuard'")
    const result = await build(project({ 'client.ts': client }), '--rendering', 'csr')

    expect(result.ok).toBe(false)
    expect(result.output).toContain('Could not resolve "./support/staleChunkGuard" from ".stone/tmp/index.ts"')
  }, 180_000)

  it('refuses app-level decorators in a .tsx file when views are lazy', async () => {
    const root = project({ 'app/Application.tsx': codeUnder(SKILL, 'The application class', 'ts')[0] })
    rmSync(join(root, 'app/Application.ts'))
    const result = await build(root, '--rendering', 'csr')

    expect(result.ok).toBe(false)
    expect(result.output).toContain('App-level configuration must live in a .ts file, not a .tsx file.')
    expect(result.output).toContain('app/Application.tsx')
  }, 180_000)

  it('does not serve a file from a dist path that has a dot-prefixed folder', async () => {
    const root = project()
    const result = await build(root, '--ssr')
    expect(result.ok).toBe(true)

    // The same build, moved under a folder that starts with a dot.
    const dotted = join(project({}), '.apps')
    mkdirSync(dotted)
    cpSync(join(root, 'dist'), join(dotted, 'dist'), { recursive: true })

    const server = await serve(dotted, 'dist/server.mjs')
    const asset = /src="(\/assets\/index-[^"]+\.js)"/.exec(await (await fetch(server.origin)).text())?.[1] ?? ''
    expect(asset).not.toBe('')

    // The file server refuses the path and the answer is cut short: the status is read, the body is dropped.
    const response = await fetch(`${server.origin}${asset}`)
    await response.body?.cancel().catch(() => undefined)

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).not.toContain('javascript')
  }, 240_000)
})

describe('stone-js-react: testing a view in a DOM', () => {
  it('mounts the browser app under the Vitest config the skill gives', async () => {
    const config = block(TESTING, 'A DOM test', 'ts', 0)
    const spec = `
import { stoneApp } from '@stone-js/core'
import { Application } from '../../app/Application'
import { MainLayout, HomePage } from '../../app/pages'

it('renders the home page in jsdom', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  window.history.pushState({}, '', '/')
  await stoneApp({ modules: [Application, MainLayout, HomePage] }).run()
  await new Promise((resolve) => setTimeout(resolve, 300))
  expect(document.body.textContent).toContain('Home')
})
`
    const root = project({ 'vitest.dom.config.ts': config, 'tests/dom/home.spec.tsx': spec })

    const outcome = await exec('node', [VITEST, 'run', '-c', 'vitest.dom.config.ts'], root)

    expect(outcome.output).toContain('1 passed')
    expect(outcome.ok).toBe(true)

    // Without the `browser` condition the same test renders nothing: the skill's warning is true.
    const without = config.replace("resolve: { conditions: ['browser'] },", '')
    expect(without).not.toBe(config)
    writeFileSync(join(root, 'vitest.plain.config.ts'), without)
    const plain = await exec('node', [VITEST, 'run', '-c', 'vitest.plain.config.ts'], root)

    expect(plain.ok).toBe(false)
  }, 240_000)
})

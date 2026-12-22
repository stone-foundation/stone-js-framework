import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { skillBlocks, codeUnder } from './skillSnippets'

const run = promisify(execFile)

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

const PACKAGE_ROOT = resolve(import.meta.dirname, '../..')
const STONE = join(PACKAGE_ROOT, 'node_modules/@stone-js/cli/bin/stone.mjs')
const VITEST = join(PACKAGE_ROOT, 'node_modules/vitest/vitest.mjs')

const created: string[] = []
const children: ChildProcess[] = []

afterAll(() => {
  children.forEach((child) => { child.kill() })
  created.forEach((path) => { rmSync(path, { recursive: true, force: true }) })
})

const block = (path: string, heading: string, lang: string, index = 0): string =>
  skillBlocks(path).filter((candidate) => candidate.lang === lang && candidate.heading.includes(heading))[index].code

interface Files { [path: string]: string }

/** A project the CLI can build: the files of the skill, a `package.json` that declares the renderer, and `node_modules`. */
function project (changes: Files = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'stone-react-recipe-'))
  created.push(root)

  const files: Files = {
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
  }

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  symlinkSync(join(PACKAGE_ROOT, 'node_modules'), join(root, 'node_modules'))

  return root
}

/** Runs `stone build` in a project: what it printed, and whether it succeeded. */
async function build (root: string, ...args: string[]): Promise<{ ok: boolean, output: string }> {
  try {
    const { stdout, stderr } = await run('node', [STONE, 'build', ...args], { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: 150_000 })
    return { ok: true, output: stdout + stderr }
  } catch (error: any) {
    return { ok: false, output: String(error.stdout ?? '') + String(error.stderr ?? '') + String(error.message) }
  }
}

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf-8')

async function freePort (): Promise<number> {
  return await new Promise((resolvePort) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number }
      server.close(() => { resolvePort(port) })
    })
  })
}

/** Starts `dist/server.mjs` and waits until it answers; what it printed is kept for the test to read. */
async function serve (root: string): Promise<{ origin: string, printed: () => string }> {
  const port = await freePort()
  const child = spawn('node', ['dist/server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port) } })
  children.push(child)

  let printed = ''
  child.stdout.on('data', (chunk) => { printed += String(chunk) })
  child.stderr.on('data', (chunk) => { printed += String(chunk) })

  const origin = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try { await fetch(origin); return { origin, printed: () => printed } } catch { await new Promise((resolveTick) => setTimeout(resolveTick, 100)) }
  }
  throw new Error(`The server did not answer on ${origin}:\n${printed}`)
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
    const server = await serve(root)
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

  it('stops the SSR build on a backtick in index.html, in the template the server keeps', async () => {
    const html = block(REFERENCE, 'index.html', 'html').replace('<title>Loading</title>', '<title>Loading</title>\n    <!-- run `npm run build` -->')
    const result = await build(project({ 'index.html': html }), '--ssr')

    expect(result.ok).toBe(false)
    expect(result.output).toContain('.stone/tmp/template.mjs')
    expect(result.output).toContain('run `npm run build`')
  }, 180_000)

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
    const dotted = join(mkdtempSync(join(tmpdir(), 'stone-react-recipe-')), '.apps')
    created.push(dirname(dotted))
    mkdirSync(dotted)
    const { cpSync } = await import('node:fs')
    cpSync(join(root, 'dist'), join(dotted, 'dist'), { recursive: true })
    symlinkSync(join(PACKAGE_ROOT, 'node_modules'), join(dotted, 'node_modules'))

    const server = await serve(dotted)
    const asset = /src="(\/assets\/index-[^"]+\.js)"/.exec(await (await fetch(server.origin)).text())?.[1] ?? ''
    expect(asset).not.toBe('')

    expect((await fetch(`${server.origin}${asset}`)).status).toBe(500)
  }, 240_000)
})

describe('stone-js-react: testing a view in a DOM', () => {
  it('mounts the browser app under the Vitest config the skill gives', async () => {
    const config = block(SKILL, 'Test a view', 'ts', 1)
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

    const outcome = await run('node', [VITEST, 'run', '-c', 'vitest.dom.config.ts'], { cwd: root, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 })
      .then((done) => ({ ok: true, output: done.stdout + done.stderr }), (error: any) => ({ ok: false, output: String(error.stdout) + String(error.stderr) }))

    expect(outcome.output).toContain('1 passed')
    expect(outcome.ok).toBe(true)

    // Without the `browser` condition the same test renders nothing: the skill's warning is true.
    const without = config.replace("resolve: { conditions: ['browser'] },", '')
    expect(without).not.toBe(config)
    writeFileSync(join(root, 'vitest.plain.config.ts'), without)
    const plain = await run('node', [VITEST, 'run', '-c', 'vitest.plain.config.ts'], { cwd: root, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 })
      .then((done) => ({ ok: true, output: done.stdout + done.stderr }), (error: any) => ({ ok: false, output: String(error.stdout) + String(error.stderr) }))

    expect(plain.ok).toBe(false)
  }, 240_000)
})

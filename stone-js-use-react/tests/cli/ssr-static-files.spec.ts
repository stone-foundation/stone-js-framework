// @vitest-environment node
import net from 'node:net'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { delimiter, join, resolve as resolvePath } from 'node:path'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'

/**
 * What a built SSR server does with the files next to it.
 *
 * Nothing here is mocked: a real application is built by the real CLI with the packages of this
 * workspace, the resulting `dist/server.mjs` is launched as a real process from several working
 * directories, and the files are asked for over HTTP.
 *
 * The defect this guards: the server resolved its static files against `process.cwd()`. Launched from
 * the project root (the command the documentation gives), `/assets/<bundle>.js` was a 404, so a
 * server-rendered page arrived without its JavaScript and its CSS, while the same server answered
 * `/package.json`, `/app/Application.ts` and `/dist/server.mjs` with the real files. Launched from
 * `dist/`, it worked. Where the server is started is a deployment detail, and it decided both.
 */

const packageDir = resolvePath(fileURLToPath(new URL('.', import.meta.url)), '../..')
const root = resolvePath(packageDir, '..')
const labApp = join(root, 'stone-js-lab/apps/ssr')
const cliBin = join(labApp, 'node_modules/@stone-js/cli/bin/stone.mjs')

const CANARY = 'CANARY-this-file-must-never-be-served'

/** A port nothing is listening on, asked of the kernel rather than guessed. */
async function freePort (): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })
}

/** The environment a build or a server runs in: this process's, minus what makes it a test run. */
function cleanEnv (extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST'))
  return { ...Object.fromEntries(inherited), NODE_ENV: 'production', ...extra }
}

/** Builds a copy of the lab SSR application, so the workspace itself is never written to. */
function buildProject (patch?: (project: string) => void): string {
  const project = mkdtempSync(join(tmpdir(), 'stone-ssr-static-'))

  cpSync(labApp, project, {
    recursive: true,
    filter: (source) => !/[\\/](node_modules|dist|\.stone|coverage)$/.test(source)
  })
  symlinkSync(join(labApp, 'node_modules'), join(project, 'node_modules'), 'dir')

  // Files that sit where the server is launched from, and that no visitor may ever read.
  writeFileSync(join(project, 'canary.txt'), CANARY)
  writeFileSync(join(project, 'secrets.json'), JSON.stringify({ token: CANARY }))
  writeFileSync(join(project, '.env'), `SECRET_TOKEN=${CANARY}\n`)

  patch?.(project)

  // The build resolves the Babel plugins this package depends on from the project. A pnpm install
  // keeps them out of the application's reach, and pnpm only papers over that for what it launches
  // itself, so the build is told where they are rather than relying on how the test was started.
  const NODE_PATH = [join(packageDir, 'node_modules'), process.env.NODE_PATH].filter((path) => path !== undefined).join(delimiter)
  const build = spawnSync(process.execPath, [cliBin, 'build'], { cwd: project, env: cleanEnv({ NODE_PATH }), encoding: 'utf-8' })

  if (build.status !== 0 || !existsSync(join(project, 'dist/server.mjs'))) {
    throw new Error(`The build failed (exit ${String(build.status)}):\n${build.stdout}\n${build.stderr}`)
  }

  return project
}

/** Removes a built project. The symlinked `node_modules` is unlinked first: it belongs to the workspace. */
function removeProject (project: string): void {
  if (existsSync(join(project, 'node_modules'))) { unlinkSync(join(project, 'node_modules')) }
  rmSync(project, { recursive: true, force: true })
}

interface RunningServer {
  base: string
  stop: () => Promise<void>
}

/** Starts a built server as a real process, from a working directory of the caller's choosing. */
async function startServer (entry: string, cwd: string): Promise<RunningServer> {
  const port = await freePort()
  const output: string[] = []
  const child: ChildProcess = spawn(process.execPath, [entry], {
    cwd,
    env: cleanEnv({ PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe']
  })

  child.stdout?.on('data', (chunk) => output.push(String(chunk)))
  child.stderr?.on('data', (chunk) => output.push(String(chunk)))

  const stop = async (): Promise<void> => {
    if (child.exitCode !== null) { return }
    child.kill('SIGTERM')
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000))
    ])
    if (child.exitCode === null) { child.kill('SIGKILL') }
  }

  const base = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 60_000

  while (Date.now() < deadline) {
    if (child.exitCode !== null) { break }
    try {
      await fetch(base, { signal: AbortSignal.timeout(2000) })
      return { base, stop }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }

  await stop()
  throw new Error(`The server never answered (exit ${String(child.exitCode)}):\n${output.join('')}`)
}

/** What came back, as bytes: a status line alone cannot tell a page from a file. */
async function get (base: string, path: string): Promise<{ status: number, body: Buffer }> {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) })
  return { status: response.status, body: Buffer.from(await response.arrayBuffer()) }
}

/** Whether a response is the file itself. */
const isTheFile = (response: { status: number, body: Buffer }, file: string): boolean =>
  response.status === 200 && response.body.equals(readFileSync(file))

describe('the built SSR server and its static files', () => {
  let project: string
  const toClean: string[] = []

  /** The client bundle files the page links to: what a browser asks for right after the document. */
  const clientAssets = (dist: string): string[] =>
    readdirSync(join(dist, 'assets')).filter((name) => /\.(js|css)$/.test(name) && !name.startsWith('server-'))

  beforeAll(() => {
    project = buildProject()
    toClean.push(project)
  }, 300_000)

  afterAll(() => {
    toClean.forEach(removeProject)
  })

  // Every way the same build is started. The answer must not depend on which one.
  const launches: Array<[string, () => { entry: string, cwd: string }]> = [
    ['the project root', () => ({ entry: 'dist/server.mjs', cwd: project })],
    ['dist', () => ({ entry: 'server.mjs', cwd: join(project, 'dist') })],
    ['an unrelated directory', () => ({ entry: join(project, 'dist/server.mjs'), cwd: tmpdir() })],
    ['a dist copied elsewhere, as an image does', () => {
      const moved = mkdtempSync(join(tmpdir(), 'stone-ssr-moved-'))
      toClean.push(moved)
      cpSync(join(project, 'dist'), moved, { recursive: true })
      return { entry: join(moved, 'server.mjs'), cwd: project }
    }]
  ]

  it.each(launches)('serves the client bundle when started from %s', async (_name, launch) => {
    const { entry, cwd } = launch()
    const dist = join(project, 'dist')
    const server = await startServer(entry, cwd)

    try {
      const assets = clientAssets(dist)
      expect(assets.length).toBeGreaterThan(0)

      for (const asset of assets) {
        const response = await get(server.base, `/assets/${asset}`)

        expect(response.status).toBe(200)
        expect(isTheFile(response, join(dist, 'assets', asset))).toBe(true)
      }

      expect((await get(server.base, '/')).status).toBe(200)
    } finally {
      await server.stop()
    }
  }, 90_000)

  it.each(launches)('never serves the project when started from %s', async (_name, launch) => {
    const { entry, cwd } = launch()
    const server = await startServer(entry, cwd)

    try {
      const leaked = [
        ['/package.json', join(project, 'package.json')],
        ['/app/Application.ts', join(project, 'app/Application.ts')],
        ['/dist/server.mjs', join(project, 'dist/server.mjs')],
        ['/stone.config.mjs', join(project, 'stone.config.mjs')],
        ['/canary.txt', join(project, 'canary.txt')],
        ['/secrets.json', join(project, 'secrets.json')]
      ]

      for (const [path, file] of leaked) {
        const response = await get(server.base, path)

        expect(isTheFile(response, file), `${path} was served`).toBe(false)
        expect(response.body.toString('utf-8'), `${path} leaked the canary`).not.toContain(CANARY)
      }

      // A dotfile at the root is the file most worth stealing. It must be unreachable, and not
      // because a lower layer happened to refuse it with an error page.
      const env = await get(server.base, '/.env')

      expect(env.body.toString('utf-8')).not.toContain(CANARY)
      expect(env.status).not.toBe(500)
    } finally {
      await server.stop()
    }
  }, 90_000)
})

describe('a built SSR server whose application sets stone.http.files.rootDir', () => {
  it('serves that directory, and only that one, wherever it is started', async () => {
    const project = buildProject((dir) => {
      const entry = join(dir, 'app/Application.ts')
      const source = readFileSync(entry, 'utf-8')
      const configured = source.replace(
        'logger: { level: LogLevel.INFO }',
        `logger: { level: LogLevel.INFO }, http: { files: { rootDir: ${JSON.stringify(join(dir, 'uploads'))} } }`
      )

      expect(configured).not.toBe(source)
      mkdirSync(join(dir, 'uploads'))
      writeFileSync(join(dir, 'uploads/hello.txt'), 'served from the directory the application chose')
      writeFileSync(entry, configured)
    })

    try {
      const dist = join(project, 'dist')
      const [asset] = readdirSync(join(dist, 'assets')).filter((name) => name.endsWith('.js') && !name.startsWith('server-'))

      for (const [entry, cwd] of [['dist/server.mjs', project], ['server.mjs', dist]]) {
        const server = await startServer(entry, cwd)

        try {
          const hello = await get(server.base, '/hello.txt')

          expect(hello.status).toBe(200)
          expect(hello.body.toString('utf-8')).toBe('served from the directory the application chose')

          // The application's directory replaces the default; it does not add to it.
          expect(isTheFile(await get(server.base, `/assets/${asset}`), join(dist, 'assets', asset))).toBe(false)
          expect(isTheFile(await get(server.base, '/package.json'), join(project, 'package.json'))).toBe(false)
        } finally {
          await server.stop()
        }
      }
    } finally {
      removeProject(project)
    }
  }, 180_000)
})

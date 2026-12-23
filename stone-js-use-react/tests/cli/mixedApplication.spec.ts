// @vitest-environment node
import net from 'node:net'
import { tmpdir } from 'node:os'
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * One application that is a React app AND an API, built and run as a developer would.
 *
 * The pages come from `@UseReact()` and `@Browser()`, the routes from a `@Controller`, and the
 * server from `@NodeHttp()`. Nothing here is mocked: the CLI is the real `stone` binary of this
 * workspace, the application is a temporary project whose `node_modules` points at the workspace's
 * built packages, and what is asserted is what a browser would receive.
 *
 * What it guards, each one a defect that shipped with every unit test green:
 * - `stone dev` served the client only: the controller of the same application answered with the
 *   single page application's shell, and `POST` answered 404.
 * - The built server served its client assets from the working directory. Started from the project
 *   root (a container's `WORKDIR`), it served none of them and served the project instead.
 * - An application without `assets/css/index.css` was built with a `<link>` to the absolute path of
 *   that file on the disk of whoever ran the build.
 *
 * It needs the packages built (`pnpm build`), as the CLI test of `stone dev` does.
 */
const packageRoot = resolvePath(dirname(fileURLToPath(import.meta.url)), '../..')
const stoneBin = join(packageRoot, 'node_modules/@stone-js/cli/bin/stone.mjs')
const SECRET = 'a-secret-that-must-not-be-served'
const children = new Set<ChildProcess>()
const directories: string[] = []

/** A port nothing is listening on, asked of the kernel rather than guessed. */
const freePort = async (): Promise<number> => {
  return await new Promise<number>((resolve, reject) => {
    const probe = net.createServer()

    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

/** Whether something accepts connections on the port. */
const isListening = async (port: number): Promise<boolean> => {
  return await new Promise<boolean>((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })

    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => { socket.destroy(); resolve(false) })
  })
}

const sleep = async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

/** Polls until the check passes, and says what it saw last when it never does. */
const eventually = async <T>(what: string, check: () => Promise<T | undefined>, timeout = 60_000): Promise<T> => {
  const deadline = Date.now() + timeout
  let last: unknown

  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value !== undefined) { return value }
    } catch (error) {
      last = error
    }
    await sleep(250)
  }

  throw new Error(`Timed out waiting for ${what}${last === undefined ? '' : `: ${String(last)}`}`)
}

/**
 * A project the way `@stone-js/create` lays one out, with the workspace's packages as its
 * dependencies.
 */
const createProject = (withStylesheet: boolean): string => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'stone-mixed-')))
  const write = (file: string, content: string): void => {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    writeFileSync(join(dir, file), content)
  }

  directories.push(dir)

  // What the CLI reads to know what it is building: a directory that does not depend on the
  // framework is refused, and the React plugin takes the build over when `@stone-js/use-react` is a
  // dependency.
  const dependencies = Object.fromEntries([
    '@stone-js/core',
    '@stone-js/router',
    '@stone-js/use-react',
    '@stone-js/browser-adapter',
    '@stone-js/node-http-adapter',
    'react',
    'react-dom'
  ].map((name) => [name, '*']))

  write('package.json', JSON.stringify({ name: 'mixed', private: true, type: 'module', dependencies }))
  write('.env', `SECRET=${SECRET}\n`)
  write('public/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>')

  if (withStylesheet) { write('assets/css/index.css', 'body { margin: 0; }\n') }

  write('app/Application.ts', `
import { Routing } from '@stone-js/router'
import { Browser } from '@stone-js/browser-adapter'
import { UseReact } from '@stone-js/use-react'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp } from '@stone-js/core'

@Routing()
@Browser()
@UseReact()
@NodeHttp()
@StoneApp({ name: 'mixed' })
export class Application {}
`)

  write('app/pages/HomePage.tsx', `
import { JSX } from 'react'
import { IPage, Page, ReactIncomingEvent, HeadContext } from '@stone-js/use-react'

@Page('/')
export class HomePage implements IPage<ReactIncomingEvent> {
  head (): HeadContext { return { title: 'Home', description: 'Home' } }

  render (): JSX.Element { return <main><h1>Home page</h1></main> }
}
`)

  write('app/pages/TeamPage.tsx', `
import { JSX } from 'react'
import { IPage, Page, ReactIncomingEvent, HeadContext } from '@stone-js/use-react'

@Page('/about/team')
export class TeamPage implements IPage<ReactIncomingEvent> {
  head (): HeadContext { return { title: 'Team', description: 'Team' } }

  render (): JSX.Element { return <main><h1>Team page</h1></main> }
}
`)

  write('app/tasks/TasksController.ts', `
import { Controller, Get, Post } from '@stone-js/router'

@Controller('/tasks')
export class TasksController {
  @Get('/')
  list (): { tasks: Array<{ id: number }> } { return { tasks: [{ id: 1 }] } }

  @Post('/')
  create (): { created: boolean } { return { created: true } }
}
`)

  // The packages are the workspace's own, resolved the way pnpm lays them out for this package, plus
  // the package itself (it is a dependency of the project, not of itself).
  const modules = join(dir, 'node_modules')
  const own = join(packageRoot, 'node_modules')

  mkdirSync(join(modules, '@stone-js'), { recursive: true })
  readdirSync(own).filter((name) => !name.startsWith('.') && name !== '@stone-js').forEach((name) => {
    symlinkSync(join(own, name), join(modules, name), 'junction')
  })
  readdirSync(join(own, '@stone-js')).forEach((name) => {
    symlinkSync(join(own, '@stone-js', name), join(modules, '@stone-js', name), 'junction')
  })
  symlinkSync(packageRoot, join(modules, '@stone-js', 'use-react'), 'junction')

  return dir
}

/** Starts a process in its own group, so that whatever it starts can be stopped with it. */
const start = (args: string[], cwd: string, env: Record<string, string> = {}): { child: ChildProcess, output: string[] } => {
  const output: string[] = []
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env, FORCE_COLOR: '0' }

  // The test runner's mode is not the application's.
  delete childEnv.NODE_ENV

  const child = spawn(process.execPath, args, { cwd, detached: true, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] })

  child.stdout?.on('data', (chunk) => output.push(String(chunk)))
  child.stderr?.on('data', (chunk) => output.push(String(chunk)))
  children.add(child)

  return { child, output }
}

/** Runs `stone build` to its end. */
const build = async (dir: string): Promise<void> => {
  const { child, output } = start([stoneBin, 'build'], dir)
  const code = await new Promise<number | null>((resolve) => child.once('exit', resolve))

  if (code !== 0) { throw new Error(`stone build exited with ${String(code)}\n${output.join('')}`) }
}

/** Stops a process and everything it started, and waits for it to be gone. */
const stop = async (child: ChildProcess): Promise<void> => {
  if (child.pid === undefined) { return }

  try { process.kill(-child.pid, 'SIGKILL') } catch {}
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise((resolve) => child.once('exit', resolve))
  }
  children.delete(child)
}

const get = async (port: number, path: string, init?: RequestInit): Promise<{ status: number, type: string, body: string }> => {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(15_000), ...init })

  return { status: response.status, type: response.headers.get('content-type') ?? '', body: await response.text() }
}

/** The stylesheet the document links to, if any. */
const stylesheetOf = (html: string): string | undefined => /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/.exec(html)?.[1]

describe.skipIf(process.platform === 'win32')('a mixed application: React pages and a controller', () => {
  beforeAll(() => {
    if (!existsSync(stoneBin) || !existsSync(join(packageRoot, 'dist/cli.js'))) {
      throw new Error('The packages are not built: run `pnpm build` first.')
    }
  })

  afterAll(async () => {
    await Promise.all([...children].map(stop))
    directories.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  })

  describe('stone build', () => {
    it('links the entry stylesheet by the URL the build gave it, never by a path on the disk', async () => {
      const dir = createProject(true)

      await build(dir)

      const html = readFileSync(join(dir, 'dist/index.html'), 'utf-8')
      const href = stylesheetOf(html)

      expect(href).toMatch(/^\/assets\/.+\.css$/)
      expect(existsSync(join(dir, 'dist', href as string))).toBe(true)
      expect(html).not.toContain(dir)
    }, 180_000)

    it('links no stylesheet, and names no directory of the build machine, when the application has none', async () => {
      const dir = createProject(false)

      await build(dir)

      const html = readFileSync(join(dir, 'dist/index.html'), 'utf-8')
      const server = readFileSync(join(dir, 'dist/server.mjs'), 'utf-8')

      expect(stylesheetOf(html)).toBeUndefined()
      expect(html).not.toContain(dir)
      // The template is baked into the server too: it is the document every page is rendered into.
      expect(server).not.toMatch(new RegExp(`<link[^>]*href=\\\\?"${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    }, 180_000)

    it('builds a server that serves its client assets and its routes from any working directory', async () => {
      const dir = createProject(true)

      await build(dir)

      // The project root, not `dist/`: where a container's `WORKDIR` is, and where a developer is.
      const port = await freePort()
      const { child, output } = start([join(dir, 'dist/server.mjs')], dir, { PORT: String(port) })

      try {
        const page = await eventually('the built server to answer', async () => {
          return await get(port, '/').catch(() => undefined)
        })

        expect(page.status, output.join('')).toBe(200)
        expect(page.type).toContain('text/html')
        expect(page.body).toContain('Home page')

        const stylesheet = stylesheetOf(page.body) as string
        const script = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(page.body)?.[1] as string

        expect(stylesheet).toMatch(/^\/assets\//)
        expect(script).toMatch(/^\/assets\//)

        const css = await get(port, stylesheet)
        const js = await get(port, script)

        expect(css.status).toBe(200)
        expect(css.type).toContain('text/css')
        expect(js.status).toBe(200)
        expect(js.type).toMatch(/javascript/)
        expect((await get(port, '/favicon.svg')).status).toBe(200)

        const api = await get(port, '/tasks')

        expect(api.status).toBe(200)
        expect(api.type).toContain('application/json')
        expect(JSON.parse(api.body)).toEqual({ tasks: [{ id: 1 }] })

        // The project is not the document root: its files are not served.
        for (const path of ['/package.json', '/.env', '/app/tasks/TasksController.ts']) {
          const response = await get(port, path)

          expect(response.status, path).not.toBe(200)
          expect(response.body, path).not.toContain(SECRET)
          expect(response.body, path).not.toContain('"dependencies"')
        }
      } finally {
        await stop(child)
      }
    }, 180_000)
  })

  describe('stone dev', () => {
    it('serves the pages and the controller of the same application, and a change without restarting', async () => {
      const dir = createProject(true)
      const port = await freePort()
      const { child, output } = start([stoneBin, 'dev'], dir, { PORT: String(port) })

      try {
        const home = await eventually('the dev server to answer', async () => {
          if (child.exitCode !== null) { throw new Error(`stone dev exited with ${String(child.exitCode)}\n${output.join('')}`) }

          const response = await get(port, '/').catch(() => undefined)
          return response?.status === 200 ? response : undefined
        }).catch((error: unknown) => { throw new Error(`${String(error)}\n${output.join('')}`) })

        // A page, rendered by the application on the server and carrying Vite's client.
        expect(home.type).toContain('text/html')
        expect(home.body).toContain('Home page')
        expect(home.body).toContain('/@vite/client')

        // Served at any depth: the script is looked for from the root, not under `/about/`.
        const team = await get(port, '/about/team')

        expect(team.status).toBe(200)
        expect(team.body).toContain('Team page')
        expect(team.body).toMatch(/<script type="module" src="\/index\.ts">/)
        expect((await get(port, '/index.ts')).status).toBe(200)

        // The controller of the same application, over every method it declares.
        const list = await get(port, '/tasks')
        const created = await get(port, '/tasks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'x' })
        })

        expect(list.status).toBe(200)
        expect(list.type).toContain('application/json')
        expect(JSON.parse(list.body)).toEqual({ tasks: [{ id: 1 }] })
        expect(created.status).toBe(200)
        expect(JSON.parse(created.body)).toEqual({ created: true })

        // The files of `public/` are the client's; the project's own are not.
        expect((await get(port, '/favicon.svg')).status).toBe(200)

        for (const path of ['/package.json', '/.env']) {
          const response = await get(port, path)

          expect(response.status, path).not.toBe(200)
          expect(response.body, path).not.toContain(SECRET)
        }

        // A change to the server side is served without restarting `stone dev`. The watcher is set up
        // asynchronously and a change made before it is ready is not reported: a person is never that
        // fast, a test is, so the same change is made again, after a reload has had the time to run,
        // if it does not show.
        const controller = join(dir, 'app/tasks/TasksController.ts')
        const changed = readFileSync(controller, 'utf-8').replace('id: 1', 'id: 2')
        let reloaded: { status: number, type: string, body: string } | undefined
        const deadline = Date.now() + 60_000

        while (reloaded === undefined && Date.now() < deadline) {
          writeFileSync(controller, changed)

          const settled = Date.now() + 10_000
          while (reloaded === undefined && Date.now() < settled) {
            const response = await get(port, '/tasks').catch(() => undefined)
            reloaded = response?.body.includes('"id":2') === true ? response : undefined
            if (reloaded === undefined) { await sleep(250) }
          }
        }

        expect(reloaded?.body, output.join('')).toBeDefined()
        expect(JSON.parse(reloaded?.body as string)).toEqual({ tasks: [{ id: 2 }] })
      } finally {
        await stop(child)
      }

      await eventually('the port to be released', async () => (await isListening(port)) ? undefined : true, 10_000)
    }, 180_000)
  })
})

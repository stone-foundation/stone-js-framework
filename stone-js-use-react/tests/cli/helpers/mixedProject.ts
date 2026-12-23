import net from 'node:net'
import { tmpdir } from 'node:os'
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * What the specs that run the real `stone` binary on a real project share: a temporary project the
 * way `@stone-js/create` lays one out (React pages, a controller and the Node HTTP adapter) whose
 * `node_modules` points at this workspace's built packages, and the helpers to build it, start what
 * it built, ask it for pages, and stop all of it.
 *
 * Nothing in them is mocked. They need the packages built (`pnpm build`).
 */
export const packageRoot = resolvePath(dirname(fileURLToPath(import.meta.url)), '../../..')
export const stoneBin = join(packageRoot, 'node_modules/@stone-js/cli/bin/stone.mjs')
export const SECRET = 'a-secret-that-must-not-be-served'
const children = new Set<ChildProcess>()
const directories: string[] = []

/** A port nothing is listening on, asked of the kernel rather than guessed. */
export const freePort = async (): Promise<number> => {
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
export const isListening = async (port: number): Promise<boolean> => {
  return await new Promise<boolean>((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })

    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => { socket.destroy(); resolve(false) })
  })
}

export const sleep = async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

/** Polls until the check passes, and says what it saw last when it never does. */
export const eventually = async <T>(what: string, check: () => Promise<T | undefined>, timeout = 60_000): Promise<T> => {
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
export const createProject = ({ stylesheet = true, files = {} }: { stylesheet?: boolean, files?: Record<string, string> } = {}): string => {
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

  if (stylesheet) { write('assets/css/index.css', 'body { margin: 0; }\n') }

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

  Object.entries(files).forEach(([file, content]) => write(file, content))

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
export const start = (args: string[], cwd: string, env: Record<string, string> = {}): { child: ChildProcess, output: string[] } => {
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
export const build = async (dir: string): Promise<void> => {
  const { child, output } = start([stoneBin, 'build'], dir)
  const code = await new Promise<number | null>((resolve) => child.once('exit', resolve))

  if (code !== 0) { throw new Error(`stone build exited with ${String(code)}\n${output.join('')}`) }
}

/** Stops a process and everything it started, and waits for it to be gone. */
export const stop = async (child: ChildProcess): Promise<void> => {
  if (child.pid === undefined) { return }

  try { process.kill(-child.pid, 'SIGKILL') } catch {}
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise((resolve) => child.once('exit', resolve))
  }
  children.delete(child)
}

export const get = async (port: number, path: string, init?: RequestInit): Promise<{ status: number, type: string, body: string }> => {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(15_000), ...init })

  return { status: response.status, type: response.headers.get('content-type') ?? '', body: await response.text() }
}

/** The stylesheet the document links to, if any. */
export const stylesheetOf = (html: string): string | undefined => /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/.exec(html)?.[1]

/** Fails with the one thing to do when the packages these specs run have not been built. */
export const assertBuilt = (): void => {
  if (!existsSync(stoneBin) || !existsSync(join(packageRoot, 'dist/cli.js'))) {
    throw new Error('The packages are not built: run `pnpm build` first.')
  }
}

/** Stops every process the spec started and removes every project it created. */
export const cleanup = async (): Promise<void> => {
  await Promise.all([...children].map(stop))
  directories.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
}

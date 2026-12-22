import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * Helpers for the recipes that build a project with the CLI.
 *
 * A project is written under the system temporary directory, never inside the repository: the file server of
 * the HTTP adapter refuses a path that has a dot-prefixed folder in it, and a worktree lives under `.claude/`.
 * Its `node_modules` is the one of this package, so the CLI, the renderer and the adapters are the ones built
 * from the workspace.
 */

const run = promisify(execFile)

export const PACKAGE_ROOT = resolve(import.meta.dirname, '../..')
export const VITEST = join(PACKAGE_ROOT, 'node_modules/vitest/vitest.mjs')

const STONE = join(PACKAGE_ROOT, 'node_modules/@stone-js/cli/bin/stone.mjs')
const CLI_BABEL = join(PACKAGE_ROOT, 'node_modules/@stone-js/cli/node_modules/@babel')

const created: string[] = []
const children: ChildProcess[] = []

/** Stops the servers a test started and removes the projects it wrote. Call it from `afterAll`. */
export function cleanup (): void {
  children.forEach((child) => { child.kill() })
  created.forEach((path) => { rmSync(path, { recursive: true, force: true }) })
}

export interface Files { [path: string]: string }

/**
 * Writes a project and links its `node_modules`.
 *
 * The backend build (Rollup with Babel) resolves its Babel presets from the project, so `babel: true` links the
 * ones the CLI depends on; the React build (Vite) does not need them.
 */
export function writeProject (files: Files, options: { babel?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'stone-recipe-'))
  created.push(root)

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }

  if (options.babel === true) {
    // A directory of links, so `@babel` can be added next to what the package already has.
    const modules = join(root, 'node_modules')
    mkdirSync(modules)
    for (const entry of readdirSync(join(PACKAGE_ROOT, 'node_modules'))) {
      symlinkSync(join(PACKAGE_ROOT, 'node_modules', entry), join(modules, entry))
    }
    symlinkSync(CLI_BABEL, join(modules, '@babel'))
  } else {
    symlinkSync(join(PACKAGE_ROOT, 'node_modules'), join(root, 'node_modules'))
  }

  return root
}

/** Runs `stone build` in a project: what it printed, and whether it succeeded. */
export async function build (root: string, ...args: string[]): Promise<{ ok: boolean, output: string }> {
  try {
    const { stdout, stderr } = await run('node', [STONE, 'build', ...args], { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: 150_000 })
    return { ok: true, output: stdout + stderr }
  } catch (error: any) {
    return { ok: false, output: String(error.stdout ?? '') + String(error.stderr ?? '') + String(error.message) }
  }
}

export const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf-8')

async function freePort (): Promise<number> {
  return await new Promise((resolvePort) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number }
      server.close(() => { resolvePort(port) })
    })
  })
}

/** Starts a built server and waits until it answers. What it printed is kept for the test to read. */
export async function serve (root: string, entry: string): Promise<{ origin: string, printed: () => string }> {
  const port = await freePort()
  const child = spawn('node', [entry], { cwd: root, env: { ...process.env, PORT: String(port) } })
  children.push(child)

  let printed = ''
  child.stdout.on('data', (chunk) => { printed += String(chunk) })
  child.stderr.on('data', (chunk) => { printed += String(chunk) })

  const origin = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try { await fetch(origin); return { origin, printed: () => printed } } catch { await new Promise((tick) => setTimeout(tick, 100)) }
  }
  throw new Error(`The server did not answer on ${origin}:\n${printed}`)
}

/** Runs a command and reports whether it succeeded, with what it printed. */
export async function exec (command: string, args: string[], cwd: string): Promise<{ ok: boolean, output: string }> {
  return await run(command, args, { cwd, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }).then(
    (done) => ({ ok: true, output: done.stdout + done.stderr }),
    (error: any) => ({ ok: false, output: String(error.stdout) + String(error.stderr) })
  )
}

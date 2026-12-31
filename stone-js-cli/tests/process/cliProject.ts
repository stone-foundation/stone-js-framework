import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * What the specs in this directory share: a throwaway Stone project, and the real CLI to run in it.
 *
 * Nothing here is mocked. The question these specs ask is how a process ends (with which status,
 * after how long, with what left behind), and that is decided by the event loop, the signal
 * handlers and the child processes of a real run, which a test double has no way to reproduce.
 *
 * The project registers one build target of its own, `fixture`, whose steps are the source text a
 * test hands in, so a test controls exactly what a command does without installing a bundler: the
 * CLI is the real one, and so is everything it does around the step.
 */

const here = path.dirname(fileURLToPath(import.meta.url))

/** The `@stone-js/cli` package under test. */
export const packageRoot = path.resolve(here, '../..')

const bin = path.join(packageRoot, 'bin', 'stone.mjs')

/** Long enough for a healthy run on a loaded machine, short enough that a hang fails the suite fast. */
export const DEADLINE_MS = 20_000

const directories: string[] = []
const processes = new Set<number>()

/**
 * The steps of the `fixture` target, as source text: each is the body of a method of the builder.
 */
export interface FixtureSteps {
  build?: string
  dev?: string
  preview?: string
  /** What `stone <command>` does to prepare the application's own console, the file `.stone/console.mjs`. */
  console?: string
  /** How `stone dev` supervises the target. Defaults to `self-hosted`. */
  devMode?: 'supervised' | 'self-hosted'
}

/**
 * What a long-running server does when the CLI launches it for `dev` or `preview`: it listens on a
 * port the system picks, says who it is, and stops when asked, as a real server does.
 */
const SERVER_SOURCE = `
import net from 'node:net'

const server = net.createServer().listen(0, '127.0.0.1', () => {
  console.log(\`CHILD-READY pid=\${process.pid} port=\${server.address().port}\`)
})

const stop = () => server.close(() => process.exit(0))

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
`

/**
 * Create a Stone project in a throwaway directory.
 *
 * `node_modules` links to this package alone, so the project can import what its config needs
 * (`CliError`) and nothing is installed: the run uses the code under test and needs no network.
 *
 * @param steps - What the `fixture` target does for each command.
 * @param extraFiles - More files for the project, by path relative to it.
 * @returns The project directory, symlinks resolved.
 */
export function createCliProject (steps: FixtureSteps = {}, extraFiles: Record<string, string> = {}): string {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'stone-cli-process-')))
  directories.push(dir)

  const method = (name: string, body: string | undefined): string => `${name} () { ${body ?? ''} }`
  const server = JSON.stringify(path.join(dir, 'server.mjs'))

  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }),
    'server.mjs': SERVER_SOURCE,
    'stone.config.mjs': `
      import { CliError } from '@stone-js/cli'
      import { join } from 'node:path'
      import { mkdirSync, writeFileSync } from 'node:fs'

      export default {
        target: 'fixture',
        builders: {
          fixture: {
            target: 'fixture',
            priority: 0,
            match: () => true,
            devMode: '${steps.devMode ?? 'self-hosted'}',
            devEntry: () => ${server},
            previewEntry: () => ${server},
            resolver: () => ({
              ${method('build', steps.build)},
              ${method('dev', steps.dev)},
              ${method('preview', steps.preview)}${steps.console === undefined ? '' : `,\n              ${method('console', steps.console)}`}
            })
          }
        }
      }
    `
  }

  for (const [file, content] of Object.entries({ ...files, ...extraFiles })) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), content, 'utf-8')
  }

  mkdirSync(path.join(dir, 'node_modules', '@stone-js'), { recursive: true })
  symlinkSync(packageRoot, path.join(dir, 'node_modules', '@stone-js', 'cli'), 'dir')

  return dir
}

/**
 * Create a directory that is not a Stone project.
 *
 * @returns The directory, symlinks resolved.
 */
export function createEmptyDirectory (): string {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'stone-cli-process-')))
  directories.push(dir)
  return dir
}

/**
 * How a CLI run ended.
 */
export interface CliOutcome {
  /** The exit status, or `null` when a signal ended the process. */
  code: number | null
  /** The signal that ended the process, if one did. */
  signal: NodeJS.Signals | null
  /** Everything the run printed, both streams. */
  output: string
  /** Whether the run was still alive at the deadline and had to be killed. */
  timedOut: boolean
  /** How long the run lasted. */
  elapsedMs: number
  /** The pids of the server processes the run announced (`CHILD-READY pid=`), in order. */
  children: number[]
}

/**
 * Send a signal to the CLI once it has printed something.
 */
export interface SignalOn {
  /** What the run has to have printed first, so the signal arrives at a known moment. */
  output: string
  /** The signal to send. */
  signal: NodeJS.Signals
}

/**
 * Run the real CLI of this checkout, with a deadline, and report how the process ended.
 *
 * @param cwd - The project directory.
 * @param args - The command line.
 * @param signalOn - A signal to send once the run has printed what it is waiting for.
 * @returns How it ended: its status or signal, and what it left behind.
 */
export async function runCli (cwd: string, args: string[], signalOn?: SignalOn): Promise<CliOutcome> {
  if (!existsSync(path.join(packageRoot, 'dist', 'index.js'))) {
    throw new Error('The CLI is not built: run `pnpm --filter @stone-js/cli run build` first.')
  }

  // The test runner's own settings (NODE_ENV=test, VITEST_*) are not the CLI's business.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_ENV' && !key.startsWith('VITEST'))),
    FORCE_COLOR: '0',
    NO_COLOR: '1'
  }

  return await new Promise((resolve) => {
    const startedAt = Date.now()
    const children: number[] = []
    let output = ''
    let timedOut = false
    let signalled = false

    const child = spawn(process.execPath, [bin, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    processes.add(child.pid as number)

    const onData = (chunk: Buffer): void => {
      output += String(chunk)

      for (const match of String(chunk).matchAll(/CHILD-READY pid=(\d+)/g)) {
        children.push(Number(match[1]))
      }

      if (signalOn !== undefined && !signalled && output.includes(signalOn.output)) {
        signalled = true
        child.kill(signalOn.signal)
      }
    }

    child.stdout.on('data', onData)
    child.stderr.on('data', onData)

    const deadline = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, DEADLINE_MS)

    child.once('exit', (code, signal) => {
      clearTimeout(deadline)
      processes.delete(child.pid as number)

      // A pid is only remembered while it is known to be ours: the CLI's own, until it exits, and a
      // server it announced only if it is still running when the CLI is gone, which is the leak. Kept
      // for `cleanup`, right after, so a pid the system has recycled is never a target.
      children.filter(isAlive).forEach((pid) => processes.add(pid))

      resolve({ code, signal, output, timedOut, elapsedMs: Date.now() - startedAt, children })
    })
  })
}

/**
 * Whether a process is still running.
 *
 * @param pid - The process id.
 * @returns True when the process exists.
 */
export function isAlive (pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Wait until a process is gone, or the time is up.
 *
 * @param pid - The process id.
 * @param timeoutMs - How long to wait.
 * @returns True when the process is gone.
 */
export async function waitUntilGone (pid: number, timeoutMs = 5000): Promise<boolean> {
  const until = Date.now() + timeoutMs

  while (isAlive(pid) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return !isAlive(pid)
}

/**
 * Leave nothing behind: kill whatever a test started and did not see end, and remove the projects.
 *
 * Call it from `afterEach`. A run that went right has nothing left to kill, so this only ever acts
 * after a failure, which is exactly when a stray server would otherwise outlive the suite.
 */
export function cleanup (): void {
  for (const pid of processes) {
    try { process.kill(pid, 'SIGKILL') } catch {}
  }

  processes.clear()

  while (directories.length > 0) {
    rmSync(directories.pop() as string, { recursive: true, force: true })
  }
}

// @vitest-environment node
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * `stone build` is a command a script waits on. A build that fails has to end the process, with a
 * status that is not 0: a deploy script under `set -e`, or a CI gate, reads nothing else.
 *
 * This runs the real CLI, in a child process, on a real (tiny) application in a throwaway directory.
 * No mock can stand in for it: whether the process ends depends on what is still open in the event
 * loop when the build gives up, and only the real build leaves those things open.
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.resolve(here, '../..')

/** Long enough for a healthy failed build (a few seconds), short enough to keep the suite quick. */
const CLI_DEADLINE_MS = 20_000

const directories: string[] = []

afterEach(() => {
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
 * Create a one-page client-side application with `app/broken.ts` in it, a module that does not parse.
 *
 * Nothing is installed: `node_modules` links to the workspace packages, so the build runs with the
 * code under test and without a network. The module graph is what makes it a faithful case: the
 * router makes the views lazy, the CLI then loads the built views itself to read the routes out of
 * them, and the build fails afterwards, on `broken.ts`, in the client build.
 *
 * @returns The project directory.
 */
function createBrokenApplication (): string {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'stone-build-exit-')))
  directories.push(dir)

  const files: Record<string, string> = {
    'package.json': JSON.stringify({
      name: 'build-exit-fixture',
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
    'app/Application.ts': [
      "import { Routing } from '@stone-js/router'",
      "import { UseReact } from '@stone-js/use-react'",
      "import { Browser } from '@stone-js/browser-adapter'",
      "import { NodeConsole } from '@stone-js/node-cli-adapter'",
      "import { StoneApp } from '@stone-js/core'",
      '',
      '@Routing()',
      '@Browser()',
      '@UseReact()',
      '@NodeConsole()',
      "@StoneApp({ name: 'BuildExitFixture' })",
      'export class Application {}',
      ''
    ].join('\n'),
    'app/pages/HomePage.tsx': [
      "import { Page, StoneLink } from '@stone-js/use-react'",
      '',
      "@Page('/')",
      'export class HomePage {',
      "  render () { return <main><StoneLink to='/'>home</StoneLink></main> }",
      '}',
      ''
    ].join('\n'),
    'app/broken.ts': 'export const = 1\n'
  }

  for (const [file, content] of Object.entries(files)) {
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
  link('@stone-js/node-cli-adapter', packageDirectory('@stone-js/node-cli-adapter'))
  link('react', packageDirectory('react'))
  link('react-dom', packageDirectory('react-dom'))

  // Babel resolves the plugins the build names from the project, as a real install would provide.
  const babel = path.join(packageRoot, 'node_modules', '@babel')
  readdirSync(babel).forEach((name) => link(`@babel/${name}`, realpathSync(path.join(babel, name))))

  return dir
}

interface CliOutcome {
  code: number | null
  signal: NodeJS.Signals | null
  output: string
  timedOut: boolean
  elapsedMs: number
}

/**
 * Run the CLI of this checkout with a deadline, and report how the process ended.
 *
 * @param cwd - The project directory.
 * @param args - The command line.
 * @returns How it ended: its status, or that it had to be killed.
 */
async function runCli (cwd: string, args: string[]): Promise<CliOutcome> {
  const bin = path.join(packageDirectory('@stone-js/cli'), 'bin', 'stone.mjs')
  // The test runner's own settings (NODE_ENV=test, VITEST_*) are not the CLI's business.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_ENV' && !key.startsWith('VITEST'))),
    FORCE_COLOR: '0',
    NO_COLOR: '1'
  }

  return await new Promise((resolve) => {
    const startedAt = Date.now()
    let output = ''
    let timedOut = false

    const child = spawn(process.execPath, [bin, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (chunk) => { output += String(chunk) })
    child.stderr.on('data', (chunk) => { output += String(chunk) })

    const deadline = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, CLI_DEADLINE_MS)

    child.once('exit', (code, signal) => {
      clearTimeout(deadline)
      resolve({ code, signal, output, timedOut, elapsedMs: Date.now() - startedAt })
    })
  })
}

describe('stone build, when the build fails', () => {
  // Three builds, three routes through the same pipeline: the client bundle alone, the server bundle,
  // and the server bundle followed by the pre-render. They all load the built views in this process.
  it.each(['csr', 'ssr', 'ssg'])('ends the process with a status that is not 0 (%s)', async (rendering) => {
    const outcome = await runCli(createBrokenApplication(), ['build', '-r', rendering])

    // The case this tests is a build that failed on the broken module, not one that never started.
    expect(outcome.output, `the build did not fail on app/broken.ts, so nothing was tested:\n${outcome.output}`).toContain('app/broken.ts')

    expect(
      outcome.timedOut,
      `the build failed and printed its error, then the process stayed alive: still running ${CLI_DEADLINE_MS}ms later, it had to be killed (a script waiting on it would wait forever)`
    ).toBe(false)
    expect(outcome.code, 'a failed build must not report success').not.toBe(0)
    expect(outcome.code, `the process ended by signal ${String(outcome.signal)} instead of a status`).not.toBeNull()
  }, CLI_DEADLINE_MS + 15_000)
})

// @vitest-environment node
import { build } from 'vite'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { reactConsoleEntryPointTemplate } from '../../src/cli/stubs'

/**
 * The React console entry, built by Vite the way `stone list` builds it, then run for real.
 *
 * The template asks for the console platform. When the application has no console adapter the kernel used to
 * keep its default adapter instead, so `stone list` (or a mistyped command) started the application as if it
 * were being served and never returned. The entry now answers as an empty console: it says there are no
 * commands and returns. The process is given a deadline, because a process that does not return is the defect.
 */

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** A React application that only has the adapter its pages render with, as `basic-react` does. */
const BROWSER_ONLY = `
import { defineStoneApp } from '@stone-js/core'
import { browserAdapterBlueprint } from '@stone-js/browser-adapter'

export const Application = defineStoneApp(() => 'hello', { name: 'browser-only' }, [browserAdapterBlueprint])
`

/** The same application with a console adapter and a command. */
const WITH_CONSOLE = `
import { defineStoneApp } from '@stone-js/core'
import { browserAdapterBlueprint } from '@stone-js/browser-adapter'
import { defineCommand, nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'

export const Application = defineStoneApp(() => 'hello', { name: 'with-console' }, [browserAdapterBlueprint, nodeConsoleAdapterBlueprint])

export const Greet = defineCommand(() => 'ok', { name: 'greet', desc: 'Say hello' })
`

let project: string
let children: ChildProcess[]

const scaffold = async (application: string): Promise<void> => {
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'react-console-entry-fixture', private: true, type: 'module' }))
  symlinkSync(join(packageRoot, 'node_modules'), join(project, 'node_modules'), 'junction')
  mkdirSync(join(project, 'app'))
  writeFileSync(join(project, 'app', 'Application.mjs'), application)
  writeFileSync(join(project, 'entry.ts'), reactConsoleEntryPointTemplate('./app/**/*'))

  await build({
    root: project,
    configFile: false,
    logLevel: 'silent',
    build: {
      ssr: 'entry.ts',
      outDir: 'out',
      minify: false,
      target: 'esnext',
      rollupOptions: { output: { format: 'es', entryFileNames: 'console.mjs' } }
    }
  })
}

const runConsole = async (...args: string[]): Promise<{ code: number | null, stdout: string, stderr: string }> => {
  const child = spawn(process.execPath, [join(project, 'out', 'console.mjs'), ...args], {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0' }
  })
  children.push(child)
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += String(chunk) })
  child.stderr.on('data', (chunk) => { stderr += String(chunk) })

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`\`console.mjs ${args.join(' ')}\` did not return within 20s.\nstdout: ${stdout}\nstderr: ${stderr}`))
    }, 20_000)
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
  })
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'stone-react-console-entry-'))
  children = []
})

afterEach(() => {
  // Only the processes this test started.
  for (const child of children) { if (child.exitCode === null) { child.kill('SIGKILL') } }
  rmSync(project, { recursive: true, force: true })
})

describe('React console entry', () => {
  it('answers `--help` for an application with no console adapter, and returns', async () => {
    await scaffold(BROWSER_ONLY)

    const result = await runConsole('--help')

    expect(result.stderr).toBe('')
    expect(result.stdout).toContain('no console adapter')
    expect(result.stdout).toContain('@NodeConsole()')
    expect(result.code).toBe(0)
  }, 60_000)

  it('fails a command it cannot run, and returns', async () => {
    await scaffold(BROWSER_ONLY)

    const result = await runConsole('nosuchcommand')

    expect(result.stderr).toContain('Cannot run "nosuchcommand"')
    expect(result.stderr).toContain('no console adapter')
    expect(result.code).toBe(1)
  }, 60_000)

  it('still lists the commands of an application that has a console adapter', async () => {
    await scaffold(WITH_CONSOLE)

    const result = await runConsole('--help')

    expect(result.stdout).toContain('greet')
    expect(result.stdout).not.toContain('no console adapter')
    expect(result.code).toBe(0)
  }, 60_000)
})

import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { consoleIndexFile } from '../../src/server/stubs'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * The console entry, against real applications.
 *
 * `stone list` and `stone <custom>` build the application, then run `node .stone/console.mjs <args>` and
 * wait for it to exit. That file is `consoleIndexFile()` wrapped around the application's modules, so it is
 * run here exactly as it is generated, next to a real application, with the real adapters. Nothing is
 * mocked and the command is given a deadline: a command that does not return is the defect.
 *
 * The defect: an application that declares only an HTTP adapter (the official service starters) has no
 * console adapter, and the entry asked for the console platform anyway. The kernel quietly picked the one
 * adapter it had, so `stone list`, or a mistyped command, started the application's HTTP server and never
 * returned.
 */

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** An application with an HTTP adapter and nothing else, as `basic-service-imperative` is. */
const HTTP_ONLY = `
import { writeFileSync } from 'node:fs'
import { defineStoneApp } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

// What would start if the HTTP adapter were allowed to boot: it leaves a trace the test can look for.
const startedMarker = { stone: { lifecycleHooks: { onStart: [() => writeFileSync('http-adapter-started', '')] } } }

export const Application = defineStoneApp(() => ({ hello: 'world' }), { name: 'http-only' }, [nodeHttpAdapterBlueprint, startedMarker])
`

/** The same application, with a console adapter and one command of its own (it leaves a trace when it runs). */
const WITH_CONSOLE = `
import { writeFileSync } from 'node:fs'
import { defineStoneApp } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineCommand, nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'

export const Application = defineStoneApp(() => ({ hello: 'world' }), { name: 'with-console' }, [nodeHttpAdapterBlueprint, nodeConsoleAdapterBlueprint])

export const Greet = defineCommand(() => writeFileSync('greeted', 'hello'), { name: 'greet', desc: 'Say hello' })
`

let project: string
let children: ChildProcess[]

const scaffold = (modules: string): void => {
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'console-entry-fixture', private: true, type: 'module' }))
  symlinkSync(join(packageRoot, 'node_modules'), join(project, 'node_modules'), 'junction')
  mkdirSync(join(project, '.stone'))
  writeFileSync(join(project, '.stone', 'modules.mjs'), modules)
  writeFileSync(join(project, '.stone', 'console.mjs'), consoleIndexFile())
}

const freePort = async (): Promise<number> => await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number }
    probe.close(() => resolve(port))
  })
})

/**
 * Run the console entry with these arguments, as `stone list` and `stone <custom>` do, and wait for it to
 * return. When it has not returned by the deadline it is killed (it is a process this test started) and the
 * test fails with what it printed.
 */
const runConsole = async (...args: string[]): Promise<{ code: number | null, stdout: string, stderr: string }> => {
  const port = await freePort()
  const child = spawn(process.execPath, [join(project, '.stone', 'console.mjs'), ...args], {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', FORCE_COLOR: '0' }
  })
  children.push(child)
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += String(chunk) })
  child.stderr.on('data', (chunk) => { stderr += String(chunk) })

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`\`console.mjs ${args.join(' ')}\` did not return within 20s (the application was serving on port ${port}).\nstdout: ${stdout}\nstderr: ${stderr}`))
    }, 20_000)
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
  })
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'stone-console-entry-'))
  children = []
})

afterEach(() => {
  // Only the processes this test started.
  for (const child of children) { if (child.exitCode === null) { child.kill('SIGKILL') } }
  rmSync(project, { recursive: true, force: true })
})

describe('console entry', () => {
  describe('of an application with no console adapter', () => {
    it('answers `--help`, which is what `stone list` runs, with an empty command list, and returns', async () => {
      scaffold(HTTP_ONLY)

      const result = await runConsole('--help')

      expect(result.code).toBe(0)
      expect(result.stdout).toContain('no console adapter')
      expect(result.stdout).toContain('@NodeConsole()')
      // It never started the HTTP adapter it did not ask for.
      expect(existsSync(join(project, 'http-adapter-started'))).toBe(false)
    }, 30_000)

    it('fails a command it cannot run, which is what a mistyped `stone <command>` reaches, and returns', async () => {
      scaffold(HTTP_ONLY)

      const result = await runConsole('nosuchcommand')

      expect(result.code).toBe(1)
      expect(result.stderr).toContain('no console adapter')
      expect(existsSync(join(project, 'http-adapter-started'))).toBe(false)
    }, 30_000)
  })

  describe('of an application with a console adapter', () => {
    it('still lists its commands and returns', async () => {
      scaffold(WITH_CONSOLE)

      const result = await runConsole('--help')

      expect(result.code).toBe(0)
      expect(result.stdout).toContain('greet')
      expect(result.stdout).not.toContain('no console adapter')
    }, 30_000)

    it('still runs its commands', async () => {
      scaffold(WITH_CONSOLE)

      const result = await runConsole('greet')

      expect(result.code).toBe(0)
      expect(readFileSync(join(project, 'greeted'), 'utf-8')).toBe('hello')
    }, 30_000)
  })
})

import { tmpdir } from 'node:os'
import { createServer, connect } from 'node:net'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { spawn, spawnSync, ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * What a user sees when `stone dev` is stopped: the port it was serving on, and the process that
 * was serving it.
 *
 * Everything here is a REAL process: the real `bin/stone.mjs`, the real build of a tiny application,
 * a real server on a free port, a real signal. A test that fakes the child cannot see the defect,
 * which is not in `ProcessManager` alone but in how the entry point and the supervisor share the
 * signal: the entry point exited first, and the supervisor's handler never ran.
 *
 * It runs the built package (`dist/`), the way a user does, so the package must be built first, as it
 * must be for every consumer of this one in the workspace (`pnpm build`).
 *
 * POSIX only: on Windows `kill('SIGTERM')` is a forced termination, there is no signal to handle.
 */
const here = dirname(fileURLToPath(import.meta.url))
const cliRoot = resolve(here, '../..')
const bin = join(cliRoot, 'bin/stone.mjs')
const dist = join(cliRoot, 'dist/index.js')

const suite = process.platform === 'win32' ? describe.skip : describe

/** The application's own server: it records its pid once it is listening. */
const SERVER = `
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'

// A child that refuses to stop on SIGTERM, to prove the supervisor does not wait for ever.
if (process.env.IGNORE_SIGTERM === '1') { process.on('SIGTERM', () => {}) }

createServer((_request, response) => { response.end('ok') })
  .listen(Number(process.env.PORT), '127.0.0.1', () => { writeFileSync(process.env.PIDFILE, String(process.pid)) })
`

/** A supervisor run by hand, to stop in ways a command line cannot ask for. */
const harness = (mode: string): string => `
import { existsSync } from 'node:fs'
import { ProcessManager } from ${JSON.stringify(pathToFileURL(dist).href)}

const manager = ProcessManager.create({ command: process.execPath, args: ['server.mjs'], killTimeout: 2000 })
manager.start()

for (let i = 0; i < 400 && !existsSync(process.env.PIDFILE); i++) {
  await new Promise((resolve) => setTimeout(resolve, 50))
}

if (${JSON.stringify(mode)} === 'crash') { throw new Error('the parent crashed') }
process.exit(0)
`

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
  } catch (error: any) {
    return error.code === 'EPERM'
  }

  // A process that has exited but not been reaped still answers signal 0.
  const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim()

  return state !== '' && !state.startsWith('Z')
}

const until = async (predicate: () => boolean | Promise<boolean>, what: string, ms = 15_000): Promise<void> => {
  const deadline = Date.now() + ms

  while (Date.now() < deadline) {
    if (await predicate()) { return }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  throw new Error(`Timed out after ${ms}ms waiting for: ${what}`)
}

const freePort = async (): Promise<number> => await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number }
    probe.close(() => resolve(port))
  })
})

/** Whether something still accepts connections on the port. */
const isListening = async (port: number): Promise<boolean> => await new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => resolve(false))
})

/** The pid the application recorded once it was listening: the build comes first, hence the long wait. */
const pidOf = async (pidFile: string): Promise<number> => {
  await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '', 'the application to be listening', 45_000)

  return Number(readFileSync(pidFile, 'utf8'))
}

suite('stone dev stops its child (real processes)', () => {
  let appDir: string
  let port: number
  let pidFile: string
  const started: ChildProcess[] = []
  const bystanders: ChildProcess[] = []

  beforeAll(() => {
    appDir = mkdtempSync(join(tmpdir(), 'stone-dev-shutdown-'))
    mkdirSync(join(appDir, 'app'))
    writeFileSync(join(appDir, 'package.json'), JSON.stringify({ name: 'tiny', private: true, type: 'module', dependencies: { '@stone-js/core': '*' } }))
    writeFileSync(join(appDir, 'app/hello.mjs'), "export const hello = 'hello'\n")
    writeFileSync(join(appDir, 'server.mjs'), SERVER)
    writeFileSync(join(appDir, 'harness-normal.mjs'), harness('normal'))
    writeFileSync(join(appDir, 'harness-crash.mjs'), harness('crash'))
    // The build resolves its Babel plugins from the application's own directory.
    symlinkSync(join(cliRoot, 'node_modules'), join(appDir, 'node_modules'), 'junction')
  })

  afterAll(() => {
    rmSync(appDir, { recursive: true, force: true })
  })

  beforeEach(async () => {
    expect(existsSync(dist), `${dist} is missing: build the package first (pnpm build)`).toBe(true)
    port = await freePort()
    pidFile = join(appDir, `server-${port}.pid`)
  })

  afterEach(() => {
    // Only what this test started: nothing here is ever looked up by name or by port. The
    // application records its own pid, which is how a child that outlived its parent is found.
    const pids = [...started, ...bystanders].map((child) => child.pid)
    if (existsSync(pidFile)) { pids.push(Number(readFileSync(pidFile, 'utf8'))) }
    for (const pid of pids) {
      if (pid !== undefined && Number.isInteger(pid) && isAlive(pid)) { process.kill(pid, 'SIGKILL') }
    }
    started.length = 0
    bystanders.length = 0
  })

  const run = (args: string[], env: Record<string, string> = {}): ChildProcess => {
    const parent = spawn(process.execPath, args, {
      cwd: appDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: String(port), PIDFILE: pidFile, ...env }
    })
    started.push(parent)
    // Drain the pipes, or a chatty child blocks on a full buffer.
    parent.stdout?.resume()
    parent.stderr?.resume()

    return parent
  }

  /** Resolves with the child's liveness AT THE MOMENT the parent is gone. */
  const whenParentExits = async (parent: ChildProcess, childPid: number): Promise<boolean> => await new Promise((resolve) => {
    parent.once('exit', () => resolve(isAlive(childPid)))
  })

  const bystander = (): ChildProcess => {
    const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    bystanders.push(other)
    return other
  }

  const expectCleanShutdown = async (childPid: number, bystanderPid: number): Promise<void> => {
    await until(() => !isAlive(childPid), 'the application process to be gone')
    await until(async () => !(await isListening(port)), `port ${port} to be free`)
    expect(isAlive(bystanderPid), 'a process stone dev did not start must be left alone').toBe(true)
  }

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('stops the application when the parent receives %s, before it exits', async (signal) => {
    const other = bystander()
    const parent = run([bin, 'dev'])
    const childPid = await pidOf(pidFile)

    expect(childPid).not.toBe(parent.pid)
    expect(isAlive(childPid)).toBe(true)

    const childAliveWhenParentExited = whenParentExits(parent, childPid)
    parent.kill(signal)

    expect(await childAliveWhenParentExited, 'the parent exited while its child was still running').toBe(false)
    await expectCleanShutdown(childPid, other.pid as number)
  }, 90_000)

  it('does not wait for ever on a child that ignores SIGTERM: it is killed, and the port is freed', async () => {
    const other = bystander()
    const parent = run([bin, 'dev'], { IGNORE_SIGTERM: '1' })
    const childPid = await pidOf(pidFile)

    const childAliveWhenParentExited = whenParentExits(parent, childPid)
    parent.kill('SIGTERM')

    expect(await childAliveWhenParentExited, 'the parent exited while its child was still running').toBe(false)
    await expectCleanShutdown(childPid, other.pid as number)
  }, 90_000)

  it('a second signal does not make the parent leave without its child, whatever it takes to stop it', async () => {
    const other = bystander()
    const parent = run([bin, 'dev'], { IGNORE_SIGTERM: '1' })
    const childPid = await pidOf(pidFile)

    // The impatient second Ctrl+C is ignored while the stop is under way (the stop is bounded: the child
    // is killed after `killTimeout`), and the parent must not leave the child behind in any case.
    const exited = new Promise<void>((resolve) => parent.once('exit', () => resolve()))
    parent.kill('SIGTERM')
    parent.kill('SIGTERM')
    await exited

    await expectCleanShutdown(childPid, other.pid as number)
  }, 90_000)

  it.each(['normal', 'crash'] as const)('stops the application when the parent exits on its own (%s exit)', async (mode) => {
    const other = bystander()
    const parent = run([`harness-${mode}.mjs`])
    const exitCode = new Promise<number | null>((resolve) => parent.once('exit', (code) => resolve(code)))
    const childPid = await pidOf(pidFile)

    expect(await exitCode).toBe(mode === 'crash' ? 1 : 0)
    await expectCleanShutdown(childPid, other.pid as number)
  }, 90_000)
})

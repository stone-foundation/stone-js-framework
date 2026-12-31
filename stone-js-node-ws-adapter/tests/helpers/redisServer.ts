import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A Redis the tests can talk to: its URL, and how to stop it. */
export interface RealRedis {
  url: string
  stop: () => Promise<void>
}

/**
 * Find a real Redis for the tests that want one. (The same helper as in the `@stone-js/realtime` tests:
 * a package's tests do not reach into another package's folder.)
 *
 * `STONE_TEST_REDIS_URL` points at one that is already running (CI service, local container). Failing
 * that, a `redis-server` binary is started on a free port, with nothing persisted, and stopped with
 * the tests: `STONE_REDIS_SERVER` names the binary, else it is looked up on the `PATH`. With neither,
 * there is no real Redis and the answer is `undefined`: the tests that need one say so and skip, and
 * what they would have checked is checked against the in-repo wire stand-in instead.
 *
 * @returns The Redis, or `undefined` when there is none.
 */
export async function findRedis (): Promise<RealRedis | undefined> {
  const existing = process.env.STONE_TEST_REDIS_URL
  if (existing !== undefined && existing !== '') { return { url: existing, stop: async () => {} } }

  const binary = process.env.STONE_REDIS_SERVER ?? 'redis-server'
  const port = await freePort()
  const directory = mkdtempSync(join(tmpdir(), 'stone-redis-'))
  const child = spawn(binary, ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', directory], { stdio: 'ignore' })

  const started = await new Promise<boolean>((resolve) => {
    child.once('error', () => { resolve(false) })
    child.once('exit', () => { resolve(false) })
    waitForPort(port).then(resolve, () => { resolve(false) })
  })

  if (!started) {
    child.kill()
    rmSync(directory, { recursive: true, force: true })
    return undefined
  }

  return {
    url: `redis://127.0.0.1:${port}`,
    stop: async () => { await terminate(child); rmSync(directory, { recursive: true, force: true }) }
  }
}

async function freePort (): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => { probe.listen(0, '127.0.0.1', resolve) })
  const { port } = probe.address() as AddressInfo
  await new Promise<void>((resolve) => { probe.close(() => { resolve() }) })
  return port
}

async function waitForPort (port: number): Promise<boolean> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const open = await new Promise<boolean>((resolve) => {
      const socket = connect(port, '127.0.0.1')
      socket.once('connect', () => { socket.destroy(); resolve(true) })
      socket.once('error', () => { resolve(false) })
    })
    if (open) { return true }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}

async function terminate (child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) { return }
  await new Promise<void>((resolve) => {
    child.once('exit', () => { resolve() })
    child.kill('SIGTERM')
  })
}

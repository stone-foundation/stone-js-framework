import path from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { cleanup, createCliProject, DEADLINE_MS, isAlive, runCli, waitUntilGone } from './cliProject'

/**
 * How `stone dev` ends when it did not go well, with the real CLI and a real server process.
 *
 * Two things are wrong if the answer is `0`: a dev server that never started because its first build
 * failed, and a dev server that something other than the developer killed. A script, a task runner or
 * `npm run dev` reads `0` as "it ran and was stopped", and has no other way to learn the difference.
 *
 * The server of these projects writes its pid to a file, so a test can kill it from outside the CLI the
 * way the system does (the out-of-memory killer, `kill -9`, a crash), which no double of a child
 * process can reproduce: what the CLI is told depends on how the operating system ended the child.
 */
describe('stone dev that does not go well', () => {
  afterEach(cleanup)

  /** A server that announces itself and writes its pid, and answers a stop request only if told to. */
  const serverSource = (pidFile: string, handlesStop: boolean): string => `
    import net from 'node:net'
    import { writeFileSync } from 'node:fs'

    const server = net.createServer().listen(0, '127.0.0.1', () => {
      writeFileSync(${JSON.stringify(pidFile)}, String(process.pid))
      console.log(\`CHILD-READY pid=\${process.pid} port=\${server.address().port}\`)
    })

    ${handlesStop
      ? "const stop = () => server.close(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop)"
      : '// No handler: a signal ends this process the way the system ends any process.'}
  `

  /** A self-hosted `stone dev` project whose server is the one above, and where its pid will be. */
  const devProject = (options: { handlesStop?: boolean, exitWith?: number } = {}): { dir: string, pidFile: string } => {
    const dir = createCliProject({ devMode: 'self-hosted' })
    const pidFile = path.join(dir, 'server.pid')
    const source = options.exitWith === undefined
      ? serverSource(pidFile, options.handlesStop ?? false)
      : `console.log('CHILD-READY pid=' + process.pid); process.exit(${options.exitWith})`
    writeFileSync(path.join(dir, 'server.mjs'), source, 'utf-8')
    return { dir, pidFile }
  }

  /** The pid of the server, once it is up. */
  const serverPid = async (pidFile: string): Promise<number> => {
    const until = Date.now() + DEADLINE_MS

    while (!existsSync(pidFile) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 25))
    }

    return Number(readFileSync(pidFile, 'utf-8'))
  }

  describe('when the first build fails', () => {
    it.each(['supervised', 'self-hosted'] as const)('ends with a failure and launches no server (%s)', async (devMode) => {
      const dir = createCliProject({ devMode, dev: "throw new Error('first-build-exploded')" })

      const outcome = await runCli(dir, ['dev'])

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(1)
      expect(outcome.children).toEqual([])
    }, DEADLINE_MS + 5000)

    it('still runs the server when the first build succeeds (supervised)', async () => {
      const dir = createCliProject({ devMode: 'supervised', dev: "console.log('BUILT')" })

      const outcome = await runCli(dir, ['dev'], { output: 'CHILD-READY', signal: 'SIGTERM' })

      expect(outcome.output).toContain('BUILT')
      expect(outcome.children).toHaveLength(1)
      expect(outcome.code).toBe(0)
      expect(await waitUntilGone(outcome.children[0])).toBe(true)
    }, DEADLINE_MS + 5000)
  })

  describe('when the server is killed by something other than the developer', () => {
    it.each([
      ['SIGKILL', 137],
      ['SIGHUP', 129]
    ] as const)('says so and ends with 128 plus the signal when %s kills it', async (signal, status) => {
      const { dir, pidFile } = devProject()

      const running = runCli(dir, ['dev'])
      process.kill(await serverPid(pidFile), signal)
      const outcome = await running

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(status)
      expect(outcome.output).toContain(signal)
    }, DEADLINE_MS + 5000)

    it('says so when a supervised server is killed, and keeps waiting for changes', async () => {
      const dir = createCliProject({ devMode: 'supervised' })
      const pidFile = path.join(dir, 'server.pid')
      writeFileSync(path.join(dir, 'server.mjs'), serverSource(pidFile, false), 'utf-8')

      const running = runCli(dir, ['dev'])
      process.kill(await serverPid(pidFile), 'SIGKILL')
      const outcome = await running

      expect(outcome.timedOut).toBe(false)
      expect(outcome.output).toContain('SIGKILL')
      expect(outcome.output).toContain('Waiting for changes')
    }, DEADLINE_MS + 5000)
  })

  describe('when the server is stopped, by the developer or by its own request', () => {
    it.each(['SIGINT', 'SIGTERM'] as const)('ends with 0 when %s reaches a server that does not handle it', async (signal) => {
      const { dir, pidFile } = devProject()

      const running = runCli(dir, ['dev'])
      process.kill(await serverPid(pidFile), signal)
      const outcome = await running

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(0)
    }, DEADLINE_MS + 5000)

    it('ends with 0 and leaves nothing when Ctrl+C reaches the server and the CLI both, as a terminal sends it', async () => {
      const { dir, pidFile } = devProject()

      // The terminal signals the whole foreground group at once, so the server may end before or
      // after the CLI has looked: both orders are the developer's stop.
      const running = runCli(dir, ['dev'], { output: 'CHILD-READY', signal: 'SIGINT' })
      const pid = await serverPid(pidFile)
      try { process.kill(pid, 'SIGINT') } catch {}
      const outcome = await running

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(0)
      expect(await waitUntilGone(pid)).toBe(true)
    }, DEADLINE_MS + 5000)

    it('ends with 0 and leaves nothing when only the CLI is told to stop and the server handles it', async () => {
      const { dir, pidFile } = devProject({ handlesStop: true })

      const outcome = await runCli(dir, ['dev'], { output: 'CHILD-READY', signal: 'SIGTERM' })
      const pid = Number(readFileSync(pidFile, 'utf-8'))

      expect(outcome.code).toBe(0)
      expect(isAlive(pid)).toBe(false)
    }, DEADLINE_MS + 5000)

    it.each([0, 3])('mirrors the status %i of a server that ends by itself', async (status) => {
      const { dir } = devProject({ exitWith: status })

      const outcome = await runCli(dir, ['dev'])

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(status)
    }, DEADLINE_MS + 5000)
  })
})

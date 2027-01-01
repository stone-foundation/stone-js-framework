// @vitest-environment node
import path from 'node:path'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { DEADLINE_MS, cleanup, createCliProject, runCli, waitUntilGone } from './cliProject'

/**
 * What a signal does to the CLI depends on what the command is doing, and only a real process shows it.
 *
 * - A build that a signal interrupts did not finish, so it is not a success: the process leaves with
 *   `128 + the signal number`, which is what a shell reports for a process a signal killed.
 * - A server that is stopped did what it was asked: `stone dev` and `stone preview` stop what they
 *   launched, wait until it is gone, and leave with `0`. The server used to be left running, with no
 *   parent, because the entry point ended the process before the command could stop it.
 *
 * Each case sends a real signal to the real CLI, in a child process, on a throwaway project. The
 * servers listen on a port the system picks, and `cleanup` kills whatever a failed test left behind.
 */

afterEach(cleanup)

const WAITING = 'BUILD-STARTED'
const READY = 'CHILD-READY'

/** A build that has started and does not end by itself, so the signal arrives in the middle of it. */
const SLOW_BUILD = `console.log('${WAITING}'); return new Promise((resolve) => setTimeout(resolve, 60000))`

describe('stone, when a signal arrives during a build', () => {
  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143]
  ] as const)('ends with 128 plus the signal number on %s: %i, never with 0', async (signal, code) => {
    const project = createCliProject({ build: SLOW_BUILD })

    const outcome = await runCli(project, ['build'], { output: WAITING, signal })

    expect(outcome.timedOut, `the build was signalled and did not end:\n${outcome.output}`).toBe(false)
    expect(outcome.code, `ended by ${String(outcome.signal)} instead of a status`).toBe(code)
  }, DEADLINE_MS + 10_000)
})

describe.each([
  ['stone dev (the target reloads itself)', ['dev'], { devMode: 'self-hosted' as const }],
  ['stone dev (the CLI restarts the server)', ['dev'], { devMode: 'supervised' as const }],
  ['stone preview', ['preview'], {}]
])('%s, when a signal arrives', (_name, args, steps) => {
  it.each(['SIGINT', 'SIGTERM'] as const)('stops the server it launched, then ends with 0, on %s', async (signal) => {
    const project = createCliProject(steps)

    const outcome = await runCli(project, args, { output: READY, signal })

    expect(outcome.timedOut, `the CLI was signalled and did not end:\n${outcome.output}`).toBe(false)
    expect(outcome.code, `ended by ${String(outcome.signal)} instead of a status`).toBe(0)

    // The server is the point: it must be gone, not left running with the CLI's parent gone.
    expect(outcome.children).toHaveLength(1)
    expect(await waitUntilGone(outcome.children[0]), `the server (pid ${outcome.children[0]}) outlived the CLI`).toBe(true)
  }, DEADLINE_MS + 10_000)
})

describe.each(['self-hosted', 'supervised'] as const)('stone dev (%s), when a signal arrives during the first build', (devMode) => {
  it('ends with 0, as a Ctrl+C on a dev server does: nothing had been launched yet', async () => {
    const project = createCliProject({ dev: SLOW_BUILD, devMode })

    const outcome = await runCli(project, ['dev'], { output: WAITING, signal: 'SIGINT' })

    expect(outcome.timedOut, `the CLI was signalled and did not end:\n${outcome.output}`).toBe(false)
    expect(outcome.code, `ended by ${String(outcome.signal)} instead of a status`).toBe(0)
    expect(outcome.children).toEqual([])
  }, DEADLINE_MS + 10_000)
})

describe('stone, when a watch is stopped by a signal', () => {
  /**
   * Put a tool of the project where the command looks for it, as a process that runs until stopped.
   *
   * It answers a request to stop with `143`, the way many tools do: that status is the tool's, and a
   * stop the developer asked for is not a failure of the command.
   *
   * @param project - The project directory.
   * @param name - The tool: `vitest` and `tsc` are what `test` and `typings` run.
   */
  const install = (project: string, name: 'vitest' | 'tsc'): void => {
    const bin = path.join(project, 'node_modules', '.bin')
    const source = [
      "import net from 'node:net'",
      "const server = net.createServer().listen(0, '127.0.0.1', () => {",
      '  console.log(`CHILD-READY pid=${process.pid} port=${server.address().port}`)',
      '})',
      "process.on('SIGINT', () => process.exit(143))",
      "process.on('SIGTERM', () => process.exit(143))",
      ''
    ].join('\n')

    // `vitest` is run directly, so it is an executable in `.bin`. `tsc` is run by `node`, as the real one
    // is, and found where the package manager puts it: `typescript/bin/tsc`, whatever `.bin` holds.
    const file = name === 'vitest' ? path.join(bin, name) : path.join(project, 'node_modules', 'typescript', 'bin', name)

    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, name === 'vitest' ? `#!/usr/bin/env node\n${source}` : source, 'utf-8')
    chmodSync(file, 0o755)
  }

  it('ends `stone test --watch` with 0 once the runner is stopped', async () => {
    const project = createCliProject()
    install(project, 'vitest')

    const outcome = await runCli(project, ['test', '--watch'], { output: READY, signal: 'SIGINT' })

    expect(outcome.timedOut, `the CLI was signalled and did not end:\n${outcome.output}`).toBe(false)
    expect(outcome.code, `ended by ${String(outcome.signal)} instead of a status`).toBe(0)
    expect(outcome.children).toHaveLength(1)
    expect(await waitUntilGone(outcome.children[0]), `the runner (pid ${outcome.children[0]}) outlived the CLI`).toBe(true)
  }, DEADLINE_MS + 10_000)

  it('ends a run of `stone test` that is not a watch with 130, since it did not finish', async () => {
    const project = createCliProject()
    install(project, 'vitest')

    const outcome = await runCli(project, ['test'], { output: READY, signal: 'SIGINT' })

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(130)
    expect(await waitUntilGone(outcome.children[0]), `the runner (pid ${outcome.children[0]}) outlived the CLI`).toBe(true)
  }, DEADLINE_MS + 10_000)

  it('ends `stone typings --watch` with 0 once the checker is stopped', async () => {
    const project = createCliProject()
    install(project, 'tsc')
    mkdirSync(path.join(project, 'app'), { recursive: true })
    writeFileSync(path.join(project, 'app', 'index.ts'), 'export const answer: number = 42\n', 'utf-8')

    const outcome = await runCli(project, ['typings', '--watch'], { output: READY, signal: 'SIGTERM' })

    expect(outcome.timedOut, `the CLI was signalled and did not end:\n${outcome.output}`).toBe(false)
    expect(outcome.code, `ended by ${String(outcome.signal)} instead of a status`).toBe(0)
    expect(outcome.children).toHaveLength(1)
    expect(await waitUntilGone(outcome.children[0]), `the checker (pid ${outcome.children[0]}) outlived the CLI`).toBe(true)
  }, DEADLINE_MS + 10_000)
})

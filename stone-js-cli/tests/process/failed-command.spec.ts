// @vitest-environment node
import { DEADLINE_MS, cleanup, createCliProject, createEmptyDirectory, runCli } from './cliProject'

/**
 * A command that fails has to end the process, with a status that is not 0: a deploy script under
 * `set -e` and a CI gate read nothing else.
 *
 * Setting the status is not enough. It only takes effect once the event loop drains, and a build
 * tool can leave a handle open that keeps it alive: the React build loads a bundle that embeds
 * `react-dom/server.browser`, which opens a `MessageChannel` and never closes it. A failed build
 * then printed the right message, resolved the right status, and never ended. The step below does
 * the same thing, for the same reason, without needing React: it opens the same kind of port.
 *
 * These run the real CLI in a child process, on a real project in a throwaway directory. Whether the
 * process ends depends on what is still open when the command gives up, and only a real run has it.
 */

const LEAK = 'const channel = new MessageChannel(); channel.port1.onmessage = () => {};'

afterEach(cleanup)

describe('stone, when a command fails', () => {
  it('ends the process with status 1 even when the failed step left a handle open', async () => {
    const project = createCliProject({ build: `${LEAK} throw new TypeError('the build failed')` })

    const outcome = await runCli(project, ['build'])

    expect(
      outcome.timedOut,
      `the command failed and printed its error, then the process stayed alive for ${DEADLINE_MS}ms and had to be killed:\n${outcome.output}`
    ).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('the build failed')
  }, DEADLINE_MS + 10_000)

  it('shows where an unexpected error comes from, because nothing else says so', async () => {
    const project = createCliProject({ build: "throw new TypeError('an unexpected defect')" })

    const outcome = await runCli(project, ['build'])

    expect(outcome.code).toBe(1)
    // The stack opens with the name and the message, so one line carries both.
    expect(outcome.output).toContain('TypeError: an unexpected defect')
    expect(outcome.output).toMatch(/\n\s+at .*stone\.config\.mjs/)
  }, DEADLINE_MS + 10_000)

  it('shows only the message of an error written for the person at the terminal', async () => {
    const project = createCliProject({ build: "throw new CliError('Nothing to build: add a page first.')" })

    const outcome = await runCli(project, ['build'])

    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('Nothing to build: add a page first.')
    // A stack here would be noise: the sentence is the whole answer.
    expect(outcome.output).not.toMatch(/\n\s+at /)
  }, DEADLINE_MS + 10_000)

  it.each([
    ['dev', 'dev'],
    ['preview', 'preview']
  ])('ends the process with status 1 when the %s step fails', async (command, step) => {
    const project = createCliProject({ [step]: `${LEAK} throw new TypeError('the ${step} step failed')` })

    const outcome = await runCli(project, [command])

    expect(outcome.timedOut, `the process stayed alive after the ${step} step failed:\n${outcome.output}`).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain(`the ${step} step failed`)
    // It failed before anything was launched, so there is no server to leave behind.
    expect(outcome.children).toEqual([])
  }, DEADLINE_MS + 10_000)

  it('still ends with status 1, and the same message, outside a Stone project', async () => {
    const outcome = await runCli(createEmptyDirectory(), ['build'])

    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('This is not a Stone project.')
    expect(outcome.output).not.toMatch(/\n\s+at /)
  }, DEADLINE_MS + 10_000)

  it('still reports a missing test runner as the command failing', async () => {
    const outcome = await runCli(createCliProject(), ['test'])

    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('is not installed in this project')
  }, DEADLINE_MS + 10_000)

  it('ends with status 0 when the command succeeds', async () => {
    const project = createCliProject({ build: "console.log('BUILT')" })

    const outcome = await runCli(project, ['build'])

    expect(outcome.code).toBe(0)
    expect(outcome.output).toContain('BUILT')
  }, DEADLINE_MS + 10_000)
})

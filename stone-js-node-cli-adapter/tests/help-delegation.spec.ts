import { Config } from '@stone-js/config'
import { argv } from 'node:process'
import { NodeConsoleAdapter } from '../src/NodeConsoleAdapter'

/**
 * Real yargs, real command line. The adapter is the program the user typed, and `--help` is a flag it
 * answers itself unless the task is one it hands over to a wildcard command, which is another program.
 */

const command = (name: string, options: Record<string, unknown> = {}): any => ({
  options: { name, desc: `the ${name} command`, ...options },
  module: () => 0
})

const original = [...argv]

/** Run the adapter on a command line, and say what it printed and what reached its event handler. */
const run = async (commands: any[], ...args: string[]): Promise<{ printed: string, events: any[], exited: boolean }> => {
  argv.splice(0, argv.length, 'node', 'stone', ...args)

  const adapter = NodeConsoleAdapter.create(Config.create({ stone: { adapter: { commands } } }) as any)
  const events: any[] = []
  let printed = ''
  let exited = false

  vi.spyOn(adapter as any, 'executeHooks').mockResolvedValue(undefined)
  vi.spyOn(adapter as any, 'eventListener').mockImplementation(async (rawEvent: any) => { events.push(rawEvent); return 0 })
  vi.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => { printed += parts.join(' ') + '\n' })

  try {
    await adapter.run()
  } catch (error) {
    // yargs ends the process once it has printed a help, and the test runner turns that into an error.
    exited = String(error).includes('process.exit')
    if (!exited) { throw error }
  }

  return { printed, events, exited }
}

afterEach(() => {
  vi.restoreAllMocks()
  argv.splice(0, argv.length, ...original)
  process.exitCode = 0
})

describe('NodeConsoleAdapter, `--help` after a task', () => {
  const withWildcard = [command('list'), command('build', { alias: 'b' }), command('*')]

  it('hands `--help` to the wildcard command when the task is not one of its own', async () => {
    const { printed, events, exited } = await run(withWildcard, 'deploy', '--help')

    expect(exited).toBe(false)
    expect(printed).not.toContain('the list command')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ _extra: ['deploy'], help: true })
  })

  it('still answers `--help` itself after one of its own tasks, by name or by alias', async () => {
    for (const task of ['build', 'b']) {
      const { printed, events, exited } = await run(withWildcard, task, '--help')

      expect(exited).toBe(true)
      expect(printed).toContain('the build command')
      expect(events).toHaveLength(0)
    }
  })

  it('still answers `--help` itself when no task is typed', async () => {
    const { printed, events, exited } = await run(withWildcard, '--help')

    expect(exited).toBe(true)
    expect(printed).toContain('the list command')
    expect(events).toHaveLength(0)
  })

  it('answers `--help` itself when it has no wildcard command to hand it to', async () => {
    const { printed, events, exited } = await run([command('list'), command('build')], 'deploy', '--help')

    expect(exited).toBe(true)
    expect(printed).toContain('the list command')
    expect(events).toHaveLength(0)
  })

  it('finds the task past the flags that come before it', async () => {
    const { events } = await run(withWildcard, '--region', 'eu', 'deploy', '--help')

    expect(events[0]).toMatchObject({ _extra: ['deploy'], region: 'eu', help: true })
  })
})

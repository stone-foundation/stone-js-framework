import { Chalk } from 'chalk'
import { Config } from '@stone-js/config'
import { IncomingEvent } from '@stone-js/core'
import { PrintBannerHook } from '../src/PrintBannerHook'
import { CommandOutput } from '@stone-js/node-cli-adapter'

/**
 * Everything here runs the real hook against a real blueprint, a real event and a real
 * `CommandOutput`. The only stand-in is the console at the very edge: it records what the hook
 * wrote instead of writing it to the terminal, which is what a process's standard output is.
 */

/** A console that keeps what was logged, one entry per `console.log` call. */
const recordingConsole = (): { stdConsole: Console, lines: string[] } => {
  const lines: string[] = []
  return { lines, stdConsole: { log: (value: unknown = '') => lines.push(String(value)) } as unknown as Console }
}

/**
 * A `CommandOutput` on that console, with colours off so the assertions read the real text. The
 * banner never starts a spinner, so the spinner factory is left out.
 */
const outputOn = (stdConsole: Console): CommandOutput => {
  return CommandOutput.create({ stdConsole, smartConsole: undefined as never, format: new Chalk({ level: 0 }) as never })
}

/** The commands the CLI knows about when this one runs, as the adapter's blueprint carries them. */
const commands = [
  { module: class Build {}, isClass: true, options: { name: 'build', alias: ['prod'] } },
  { module: class Serve {}, isClass: true, options: { name: 'serve', alias: 'dev' } },
  { module: class Cache {}, isClass: true, options: { name: 'cache-clear' } },
  // A command that serves a protocol on its standard output (a stdio MCP server, a language server).
  { module: class Protocol {}, isClass: true, options: { name: 'protocol', alias: ['p', 'proto'], reservesStdout: true } }
]

/** A blueprint like the one the kernel hands the hook, with the registered commands and a version. */
const blueprintWith = (version?: string): Config => {
  return Config.create({ stone: { adapter: { commands }, builder: version === undefined ? {} : { version } } })
}

/** The event a command line becomes: its first word is the task. */
const eventFor = (task: string | undefined): IncomingEvent => {
  return IncomingEvent.create({ source: { platform: 'node_console', rawEvent: {}, rawContext: {} } as never, metadata: { _task: task } })
}

/** Run the hook for one command line and return what reached the console. */
const runHook = (task: string | undefined, version?: string): string[] => {
  const { stdConsole, lines } = recordingConsole()
  PrintBannerHook({ commandOutput: outputOn(stdConsole), blueprint: blueprintWith(version), event: eventFor(task) })
  return lines
}

const bannerCount = (lines: string[]): number => lines.filter((line) => line.includes('The continuum framework')).length

describe('PrintBannerHook', () => {
  it('prints the banner, once, for a command that does not own standard output', () => {
    const lines = runHook('build')

    expect(bannerCount(lines)).toBe(1)
    expect(lines.join('\n')).toContain('● Stone.js')
  })

  it('prints it for a command reached through any of its aliases', () => {
    expect(bannerCount(runHook('prod'))).toBe(1)
    expect(bannerCount(runHook('dev'))).toBe(1)
  })

  it('prints it for a command that has no alias', () => {
    expect(bannerCount(runHook('cache-clear'))).toBe(1)
  })

  it('prints it when no command is named at all', () => {
    expect(bannerCount(runHook(undefined))).toBe(1)
  })

  it('prints nothing for a command that declares it reserves standard output', () => {
    // The banner is text on stdout. For a command whose stdout is a protocol, the first byte a client
    // reads must belong to the protocol, so the command says so and the CLI keeps out of the way.
    expect(runHook('protocol')).toEqual([])
  })

  it('prints nothing when that command is reached through its alias', () => {
    expect(runHook('p')).toEqual([])
    expect(runHook('proto')).toEqual([])
  })

  it('does not let one command\'s declaration silence its neighbours', () => {
    expect(bannerCount(runHook('build'))).toBe(1)
    expect(bannerCount(runHook('serve'))).toBe(1)
  })

  it('shows the version the blueprint carries', () => {
    expect(runHook('build', '1.2.3').join('\n')).toMatch(/Stone\.js\s+v1\.2\.3/)
  })

  it('falls back to the CLI version when the blueprint carries none', () => {
    // `stone init` runs before any project exists, so the framework's own version is what the
    // banner must show: an empty slot told the user nothing.
    expect(runHook('build').join('\n')).toMatch(/Stone\.js\s+v\d+\.\d+\.\d+/)
  })

  it('does not throw when no command is registered', () => {
    const { stdConsole } = recordingConsole()
    const blueprint = Config.create({ stone: {} })

    expect(() => PrintBannerHook({ commandOutput: outputOn(stdConsole), blueprint, event: eventFor('build') })).not.toThrow()
  })

  it('prints nothing when the command was asked for JSON, because stdout is then data', () => {
    const commandOutput: any = { show: vi.fn(), breakLine: vi.fn(), format: chain }
    const blueprint: any = { get: vi.fn(() => '') }
    const event: any = { getMetadataValue: (key: string, fallback: unknown) => key === 'json' ? true : fallback }

    PrintBannerHook({ commandOutput, blueprint, event })

    expect(commandOutput.show).not.toHaveBeenCalled()
    expect(blueprint.get).not.toHaveBeenCalled()
  })

  it('still prints it for a command that did not ask for JSON', () => {
    const commandOutput: any = { show: vi.fn(), breakLine: vi.fn(), format: chain }
    const blueprint: any = { get: vi.fn(() => '') }
    const event: any = { getMetadataValue: (_key: string, fallback: unknown) => fallback, get: () => 'build' }

    PrintBannerHook({ commandOutput, blueprint, event })

    expect(commandOutput.show).toHaveBeenCalled()
  })

  describe('a command that owns stdout', () => {
    // A server that speaks a protocol on stdout (`stone mcp`) declares `banner: false`: a logo in front
    // of its first message is not a message, and the client that reads it rejects it.
    const commands = [
      { options: { name: 'serve', alias: ['s'], banner: false } },
      { options: { name: 'build', alias: 'b' } }
    ]
    const blueprintOf = (registered: unknown): any => ({
      get: (key: string, fallback?: unknown) => key === 'stone.adapter.commands' ? registered ?? fallback : ''
    })
    const run = (task: string, registered: unknown = commands): any => {
      const commandOutput: any = { show: vi.fn(), breakLine: vi.fn(), format: chain }
      const event: any = { getMetadataValue: (_key: string, fallback: unknown) => fallback, get: () => task }
      PrintBannerHook({ commandOutput, blueprint: blueprintOf(registered), event })
      return commandOutput
    }

    it('prints no banner when the command declares banner: false, by name or by alias', () => {
      expect(run('serve').show).not.toHaveBeenCalled()
      expect(run('s').show).not.toHaveBeenCalled()
    })

    it('still prints it for the commands that did not declare it', () => {
      expect(run('build').show).toHaveBeenCalled()
      expect(run('b').show).toHaveBeenCalled()
    })

    it('prints it when the invoked name matches no registered command or none is registered', () => {
      expect(run('unknown').show).toHaveBeenCalled()
      expect(run('', commands).show).toHaveBeenCalled()
      expect(run('serve', []).show).toHaveBeenCalled()
    })
  })
})

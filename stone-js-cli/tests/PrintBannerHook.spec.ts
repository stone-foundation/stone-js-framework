import { PrintBannerHook } from '../src/PrintBannerHook'

/** A chainable no-op formatter: callable, gettable, and string-coercible (returns ''). */
const chain: any = new Proxy(function () { return chain }, {
  apply: () => chain,
  get: (_t, prop) => (prop === Symbol.toPrimitive || prop === 'toString' || prop === 'valueOf') ? (() => '') : chain
})

describe('PrintBannerHook', () => {
  it('resolves the version from the blueprint and emits the signature banner', () => {
    const shown: unknown[] = []
    const commandOutput: any = {
      show: (s: unknown = '') => shown.push(s),
      breakLine: vi.fn(),
      format: chain
    }
    const blueprint: any = { get: vi.fn(() => '1.2.3') }

    PrintBannerHook({ commandOutput, blueprint })

    expect(blueprint.get).toHaveBeenCalledWith('stone.builder.version', '')
    // The banner emits several lines (the portal logo + the wordmark rule + subtitle).
    expect(shown.length).toBeGreaterThan(3)
  })

  it('falls back to the CLI version when the blueprint carries none', () => {
    const shown: string[] = []
    // A transparent chalk stand-in: every style is chainable and every call carries the text
    // through untouched (`format.hex(c).bold(x)`, `format.gray(x)`), so the assertion reads the
    // real banner text instead of a stubbed-out empty string.
    const tint = (value = ''): any => new Proxy(function () {}, {
      apply: (_t, _this, args: string[]) => tint(args[0] ?? value),
      get: (_t, prop) => (prop === Symbol.toPrimitive || prop === 'toString' || prop === 'valueOf')
        ? (() => value)
        : tint(value)
    })
    const plain: any = tint()
    const commandOutput: any = {
      show: (s: string = '') => shown.push(String(s)),
      breakLine: vi.fn(),
      format: plain
    }
    const blueprint: any = { get: vi.fn(() => '') }

    PrintBannerHook({ commandOutput, blueprint })

    // `stone init` runs before any project exists, so the framework's own version is what the
    // banner must show: an empty slot told the user nothing.
    expect(shown.join('\n')).toMatch(/Stone\.js\s+v\d+\.\d+\.\d+/)
  })

  it('does not throw when no version is configured', () => {
    const commandOutput: any = { show: vi.fn(), breakLine: vi.fn(), format: chain }
    const blueprint: any = { get: vi.fn(() => '') }
    expect(() => PrintBannerHook({ commandOutput, blueprint })).not.toThrow()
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

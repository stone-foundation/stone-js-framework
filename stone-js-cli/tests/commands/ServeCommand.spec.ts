import { Argv } from 'yargs'
import { IncomingEvent } from '@stone-js/core'

vi.mock('../../src/utils', async () => {
  const actual = await vi.importActual<any>('../../src/utils')
  return {
    ...actual,
  }
})

const selfHostedDev = vi.fn()
const supervisedDev = vi.fn()
const supervisedWatchFiles = vi.fn()

/**
 * Two registered targets, one of each supervision kind. The command must branch on the
 * declared capability, never on a target's name, which is what these two cover.
 */
const builderRegistry = (devMode: 'self-hosted' | 'supervised'): any => ({
  only: {
    target: devMode === 'self-hosted' ? 'react' : 'server',
    devMode,
    match: () => true,
    devEntry: () => '/dist/server.mjs',
    resolver: () => devMode === 'self-hosted'
      ? { dev: selfHostedDev }
      : { dev: supervisedDev, watchFiles: supervisedWatchFiles }
  }
})

const pmStart = vi.fn()
const pmRestart = vi.fn()
const pmStop = vi.fn()
const pmCreate = vi.fn(() => ({ start: pmStart, restart: pmRestart, stop: pmStop }))

vi.mock('../../src/server/ProcessManager', () => ({
  ProcessManager: { create: pmCreate }
}))

vi.mock('@stone-js/filesystem', () => ({
  buildPath: vi.fn(() => '/dist/server.mjs')
}))

// A chalk-like formatter: every color is a callable that also carries `.bold`; `hex(color)`
// returns a colour so `hex('#rrggbb').bold(text)` works too.
const makeColor = (): any => Object.assign((s: string) => s, { bold: (s: string) => s })
const format = new Proxy({}, { get: (_t, prop) => prop === 'hex' ? (() => makeColor()) : makeColor() })

const createContext = (): any => {
  const spinner = { succeed: vi.fn(), fail: vi.fn() }
  return {
    spinner,
    blueprint: { get: vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('self-hosted') : '') },
    commandOutput: {
      show: vi.fn(),
      breakLine: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      succeed: vi.fn(),
      spin: vi.fn(() => spinner),
      format
    }
  }
}

describe('ServeCommand', () => {
  let ServeCommand: any
  // Loaded with the command, after the modules are reset, so `instanceof` compares the same class.
  let CliError: any
  let serveCommandOptions: any
  let context: any
  let event: IncomingEvent
  // The handlers the process had before a test installed its own: a dev server owns the stop of the
  // process, so each test that runs it would otherwise leave one behind.
  const signals = ['SIGINT', 'SIGTERM'] as const
  let before: Record<string, Function[]>

  afterEach(() => {
    signals.forEach((signal) => {
      process.listeners(signal).filter((listener) => !before[signal].includes(listener)).forEach((listener) => process.off(signal, listener as () => void))
    })
  })

  beforeEach(async () => {
    vi.clearAllMocks()
    // A fresh `shutdown` module: which command owns the stop, and whether a stop has begun, is module state.
    vi.resetModules()
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))

    const mod = await import('../../src/commands/ServeCommand')
    ServeCommand = mod.ServeCommand
    serveCommandOptions = mod.serveCommandOptions
    CliError = (await import('../../src/errors/CliError')).CliError

    context = createContext()
    event = { type: 'cli', payload: {}, get: vi.fn(), is: vi.fn() } as unknown as IncomingEvent
  })

  it('launches a self-hosted dev server and follows it', async () => {
    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    expect(selfHostedDev).toHaveBeenCalledWith(event)
    expect(pmCreate).toHaveBeenCalledWith(expect.objectContaining({
      command: 'node',
      args: ['/dist/server.mjs', ...process.argv.slice(2)]
    }))
    expect(pmStart).toHaveBeenCalled()
  })

  it('builds, launches and watches a supervised dev server', async () => {
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('supervised') : '')

    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    expect(supervisedDev).toHaveBeenCalledWith(event)
    expect(context.commandOutput.spin).toHaveBeenCalledWith('Building application…')
    expect(context.spinner.succeed).toHaveBeenCalled()
    expect(supervisedWatchFiles).toHaveBeenCalled()
    expect(pmStart).toHaveBeenCalled()

    // Backend onExit: a crash keeps the watcher alive with a warning; a clean exit is silent.
    const onExit = pmCreate.mock.calls[0][0].onExit
    onExit(1, null)
    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('Server exited'))
    context.commandOutput.warn.mockClear()
    onExit(0, null)
    expect(context.commandOutput.warn).not.toHaveBeenCalled()
  })

  it('says which signal killed a supervised server, and keeps waiting for changes', async () => {
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('supervised') : '')

    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    const [{ onExit }] = pmCreate.mock.calls[0] as any[]

    onExit(null, 'SIGKILL')

    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('SIGKILL'))
    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('Waiting for changes'))
  })

  it('mirrors the child exit code for a self-hosted dev server', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))
    // version resolves to '' via the ?? fallback; the registry still has to answer.

    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    const onExit = pmCreate.mock.calls[0][0].onExit
    onExit(2, null)
    expect(exitSpy).toHaveBeenCalledWith(2)
    onExit(null, null) // null → 0 via ?? fallback
    expect(exitSpy).toHaveBeenCalledWith(0)
    exitSpy.mockRestore()
  })

  // The signal that ended the server tells who ended it. SIGINT and SIGTERM are what a developer, a
  // terminal or a supervisor sends to stop a server: that is a stop. Any other signal (the out-of-memory
  // killer's SIGKILL, a crash, a `kill -9`) is not, and a `0` there would report a failure as a success.
  it.each([['SIGINT'], ['SIGTERM']])('ends with 0 when %s ended a self-hosted server: that is a stop', async (signal) => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    await new ServeCommand(context).handle(event)
    const [{ onExit }] = pmCreate.mock.calls[0] as any[]
    onExit(null, signal)

    expect(exitSpy).toHaveBeenCalledWith(0)
    expect(context.commandOutput.error).not.toHaveBeenCalled()
    exitSpy.mockRestore()
  })

  it.each([['SIGKILL', 137], ['SIGHUP', 129], ['SIGABRT', 134]])('says so and ends with 128 plus the number when %s killed a self-hosted server', async (signal, status) => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    await new ServeCommand(context).handle(event)
    const [{ onExit }] = pmCreate.mock.calls[0] as any[]
    onExit(null, signal)

    expect(context.commandOutput.error).toHaveBeenCalledWith(expect.stringContaining(signal))
    expect(exitSpy).toHaveBeenCalledWith(status)
    exitSpy.mockRestore()
  })

  it('ends with 0 when a signal interrupts the first build, with nothing launched to stop', async () => {
    // A dev server is a server from the moment it starts: a Ctrl+C while it is still building is the
    // developer ending it, not a build that failed.
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))
    let finishBuild: () => void = () => {}
    selfHostedDev.mockImplementationOnce(async () => await new Promise<void>((resolve) => { finishBuild = resolve }))

    const running = new ServeCommand(context).handle(event)
    process.emit('SIGINT')

    await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })
    expect(pmCreate).not.toHaveBeenCalled()

    finishBuild()
    await running
    exitSpy.mockRestore()
  })

  it('stops the server it launched when a signal arrives, and only then ends with 0', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))
    let serverGone: () => void = () => {}
    pmStop.mockImplementationOnce(async () => await new Promise<void>((resolve) => { serverGone = resolve }))

    await new ServeCommand(context).handle(event)
    process.emit('SIGTERM')

    expect(pmStop).toHaveBeenCalledTimes(1)
    expect(exitSpy).not.toHaveBeenCalled()

    serverGone()

    await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })
    exitSpy.mockRestore()
  })

  // A dev server that never started is a failure, not an empty success: the command rejects so the CLI
  // ends with a failing status (the process-level proof is in `tests/process/dev-failures.spec.ts`).
  it('rejects with the reason when the first build fails, and starts and watches nothing', async () => {
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('supervised') : '')
    supervisedDev.mockRejectedValueOnce(new Error('boom'))

    const cmd = new ServeCommand(context)
    const error = await cmd.handle(event).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(CliError)
    expect(error.message).toBe('boom')
    expect(error.cause?.message).toBe('boom')
    expect(context.spinner.fail).toHaveBeenCalled()
    expect(supervisedWatchFiles).not.toHaveBeenCalled()
    expect(pmStart).not.toHaveBeenCalled()
  })

  it('rejects when the first build fails with something that is not an Error', async () => {
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('supervised') : '')
    supervisedDev.mockRejectedValueOnce('boom')

    const cmd = new ServeCommand(context)

    await expect(cmd.handle(event)).rejects.toThrow('boom')
    expect(pmStart).not.toHaveBeenCalled()
  })

  it('should rebuild and restart on a file change, and report a rebuild error', async () => {
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders' ? builderRegistry('supervised') : '')

    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    const cb = supervisedWatchFiles.mock.calls[0][0]

    // Successful live-reload cycle
    await cb('app/User.ts', 1)
    expect(supervisedDev).toHaveBeenCalledWith(event, true)
    expect(pmRestart).toHaveBeenCalled()
    expect(context.commandOutput.succeed).toHaveBeenCalled()

    // Failed live-reload cycle (non-Error rejection → `?? error` fallback)
    supervisedDev.mockRejectedValueOnce('fail')
    await cb('app/User.ts', 2)
    expect(context.commandOutput.error).toHaveBeenCalledWith(expect.stringContaining('Rebuild failed: fail'))
  })

  it('should expose correct command metadata and yargs options', () => {
    expect(serveCommandOptions.name).toBe('serve')
    expect(serveCommandOptions.alias).toBe('dev')
    expect(serveCommandOptions.args).toEqual(['[target]'])
    expect(serveCommandOptions.desc).toBe('Run project in dev mode')
  })

  it('should configure yargs options correctly with cast', () => {
    const yargs = {
      positional: vi.fn().mockReturnThis(),
      option: vi.fn().mockReturnThis()
    }

    const fn = serveCommandOptions.options as ((args: Argv<any>) => Argv<any>)
    const result = fn(yargs as any)

    // No `choices`: any registered target is accepted, and an unknown one is rejected by the
    // resolver, which can name the real list.
    expect(yargs.positional).toHaveBeenCalledWith('target', {
      type: 'string',
      desc: 'app target to serve'
    })
    expect(yargs.option).toHaveBeenCalledWith('language', {
      alias: 'lang',
      type: 'string',
      desc: 'language to use',
      choices: ['javascript', 'typescript']
    })
    expect(yargs.option).toHaveBeenCalledWith('rendering', {
      alias: 'r',
      type: 'string',
      desc: 'web rendering type',
      choices: ['csr', 'ssr']
    })
    expect(yargs.option).toHaveBeenCalledWith('imperative', {
      alias: 'i',
      type: 'boolean',
      desc: 'imperative api'
    })
    expect(result).toBe(yargs)
  })

  it('launches nothing for a target that delegates its dev server elsewhere', async () => {
    // What a native target does: Expo's own process is the dev server, so there is nothing for
    // the CLI to launch or supervise, and the dev step owns the terminal.
    context.blueprint.get = vi.fn((key: string) => key === 'stone.builder.builders'
      ? {
          only: {
            target: 'native',
            devMode: 'self-hosted',
            match: () => true,
            resolver: () => ({ dev: selfHostedDev })
          }
        }
      : '')

    const cmd = new ServeCommand(context)
    await cmd.handle(event)

    expect(selfHostedDev).toHaveBeenCalledWith(event)
    expect(pmCreate).not.toHaveBeenCalled()
  })
})

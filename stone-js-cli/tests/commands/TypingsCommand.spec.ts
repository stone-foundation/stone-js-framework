import { EventEmitter } from 'node:events'
import { Argv } from 'yargs'
import { IncomingEvent } from '@stone-js/core'

vi.mock('../../src/utils', async () => {
  const actual = await vi.importActual<any>('../../src/utils')
  return {
    ...actual,
    isTypescriptApp: vi.fn(),
    setupProcessSignalHandlers: vi.fn()
  }
})

vi.mock('@stone-js/filesystem', () => ({
  basePath: (...paths: string[]) => ['/my/project', ...paths].join('/')
}))

describe('TypingsCommand', async () => {
  let TypingsCommand: any
  let typingsCommandOptions: any
  let spawnMock: any
  let resolvers: Record<string, (script: string) => string>
  let context: any
  let event: IncomingEvent
  // The handlers the process had before a test installed its own: a watch owns the stop of the
  // process, and every test loads a fresh module, so each would otherwise leave a handler behind.
  const signals = ['SIGINT', 'SIGTERM'] as const
  let before: Record<string, Function[]>

  beforeEach(async () => {
    vi.resetModules()
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))

    spawnMock = vi.fn(() => ({
      on: vi.fn()
    }))
    vi.doMock('cross-spawn', () => ({
      default: spawnMock
    }))

    // `typescript/bin/tsc` as Node would find it from the project (`/my/project/package.json`) and from
    // the CLI (any other URL). A test replaces `resolvers[...]` with a function that throws to say
    // the package is not there.
    resolvers = {
      '/my/project/package.json': () => '/my/project/node_modules/typescript/bin/tsc',
      cli: () => '/cli/node_modules/typescript/bin/tsc'
    }
    vi.doMock('node:module', () => ({
      createRequire: (from: string) => ({ resolve: (script: string) => (resolvers[from] ?? resolvers.cli)(script) })
    }))

    const mod = await import('../../src/commands/TypingsCommand')
    TypingsCommand = mod.TypingsCommand
    typingsCommandOptions = mod.typingsCommandOptions

    const utils = await import('../../src/utils')
    vi.mocked(utils.isTypescriptApp).mockReturnValue(true)

    context = {
      blueprint: {}
    }

    event = {
      type: 'cli',
      payload: {},
      get: vi.fn()
    } as unknown as IncomingEvent
  })

  afterEach(() => {
    vi.restoreAllMocks()
    signals.forEach((signal) => {
      process.listeners(signal).filter((listener) => !before[signal].includes(listener)).forEach((listener) => process.off(signal, listener as () => void))
    })
  })

  it('should spawn tsc with --noEmit when not in watch mode', async () => {
    event.get = vi.fn().mockReturnValue(false)

    const cmd = new TypingsCommand(context)
    await cmd.handle(event)

    expect(spawnMock).toHaveBeenCalledWith(
      'node',
      ['/my/project/node_modules/typescript/bin/tsc', '--noEmit'],
      { stdio: 'inherit' }
    )
  })

  it('checks a project that does not list typescript with the one the CLI depends on', async () => {
    event.get = vi.fn().mockReturnValue(false)
    resolvers['/my/project/package.json'] = () => { throw new Error('Cannot find module') }

    await new TypingsCommand(context).handle(event)

    expect(spawnMock).toHaveBeenCalledWith(
      'node',
      ['/cli/node_modules/typescript/bin/tsc', '--noEmit'],
      { stdio: 'inherit' }
    )
  })

  it('says how to install typescript when there is none to check with', async () => {
    resolvers['/my/project/package.json'] = () => { throw new Error('Cannot find module') }
    resolvers.cli = () => { throw new Error('Cannot find module') }

    await expect(new TypingsCommand(context).handle(event)).rejects.toThrowError(/install it with `npm install --save-dev typescript`/)
    expect(spawnMock).not.toHaveBeenCalled()
  })

  it('should spawn tsc with --watch when watch is true', async () => {
    event.get = vi.fn().mockReturnValue(true)

    const cmd = new TypingsCommand(context)
    await cmd.handle(event)

    expect(spawnMock).toHaveBeenCalledWith(
      'node',
      ['/my/project/node_modules/typescript/bin/tsc', '--noEmit', '--watch'],
      { stdio: 'inherit' }
    )
  })

  it('stops the checker of a watch on a signal, waits for it, and ends with 0', async () => {
    // A watch ends when the developer ends it, so that is its normal end, and the checker must be gone
    // by then: the process leaving first would leave it running without a parent.
    const checker: any = new EventEmitter()
    checker.exitCode = null
    checker.signalCode = null
    checker.kill = vi.fn(() => true)
    spawnMock.mockReturnValue(checker)
    event.get = vi.fn().mockReturnValue(true)
    const exit = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    await new TypingsCommand(context).handle(event)
    process.emit('SIGTERM')

    expect(checker.kill).toHaveBeenCalledWith('SIGTERM')
    expect(exit).not.toHaveBeenCalled()

    // The checker answers the request with the signal's own status, as many tools do.
    checker.exitCode = 143
    checker.emit('exit', 143, null)

    await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(0) })
    expect(exit).toHaveBeenCalledTimes(1)
    exit.mockRestore()
  })

  it('should skip process spawn if not a typescript app', async () => {
    const utils = await import('../../src/utils')
    vi.mocked(utils.isTypescriptApp).mockReturnValue(false)

    const cmd = new TypingsCommand(context)
    await cmd.handle(event)

    expect(spawnMock).not.toHaveBeenCalled()
  })

  it('rejects, rather than throws, when the checker cannot be started: the caller only has to await it', async () => {
    spawnMock.mockImplementation(() => { throw new Error('spawn failed') })

    const cmd = new TypingsCommand(context)
    let answer: Promise<void> | undefined

    expect(() => { answer = cmd.handle(event) }).not.toThrow()
    await expect(answer).rejects.toThrowError('spawn failed')
  })

  it('should define correct CLI metadata', () => {
    expect(typingsCommandOptions.name).toBe('typings')
    // `-t` belongs to `stone test`, the command typed all day; typings answers to `-ty`.
    expect(typingsCommandOptions.alias).toBe('ty')
    expect(typingsCommandOptions.desc).toBe('Check code typings for typescript')
  })

  it('should configure yargs options correctly with cast', () => {
    const yargs = {
      option: vi.fn().mockReturnThis()
    }

    const fn = typingsCommandOptions.options as ((args: Argv<any>) => Argv<any>)
    const result = fn(yargs as any)

    expect(yargs.option).toHaveBeenCalledWith('watch', {
      alias: 'w',
      type: 'boolean',
      default: false,
      desc: 'Launch checker in watch mode for Typescript'
    })

    expect(result).toBe(yargs)
  })
})

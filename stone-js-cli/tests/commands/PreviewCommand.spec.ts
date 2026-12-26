import { EventEmitter } from 'node:events'
import { Argv } from 'yargs'
import { IncomingEvent } from '@stone-js/core'

const previewStep = vi.fn()
const fallbackPreviewStep = vi.fn()

vi.mock('@stone-js/filesystem', () => ({
  basePath: vi.fn(),
  buildPath: vi.fn(),
  distPath: vi.fn()
}))

vi.mock('fs-extra', () => ({
  default: {
    pathExistsSync: vi.fn()
  }
}))

describe('PreviewCommand', async () => {
  let PreviewCommand: any
  let previewCommandOptions: any
  let buildPath: any
  let distPath: any
  let basePath: any
  let pathExistsSync: any
  let spawnMock: any
  let context: any
  let event: IncomingEvent

  beforeEach(async () => {
    vi.resetModules()

    spawnMock = vi.fn(() => ({
      on: vi.fn()
    }))
    vi.doMock('cross-spawn', () => ({
      default: spawnMock
    }))

    const mod = await import('../../src/commands/PreviewCommand')
    PreviewCommand = mod.PreviewCommand
    previewCommandOptions = mod.previewCommandOptions

    const fs = await import('@stone-js/filesystem')
    buildPath = fs.buildPath
    distPath = fs.distPath
    basePath = fs.basePath

    const fsExtra = await import('fs-extra')
    pathExistsSync = fsExtra.default.pathExistsSync

    const utils = await import('../../src/utils')
    buildPath.mockReturnValue('/build/preview.mjs')
    distPath.mockReturnValue('/dist/index.mjs')

    context = {
      blueprint: {
        meta: {},
        get: vi.fn((key: string, fallback?: unknown) => {
          if (key === 'stone.builder.builders') {
            return {
              react: {
                target: 'react',
                priority: 10,
                match: () => true,
                previewEntry: () => '/build/preview.mjs',
                resolver: () => ({ preview: previewStep })
              },
              server: {
                target: 'server',
                priority: 100,
                match: () => true,
                previewEntry: () => '/dist/index.mjs',
                resolver: () => ({ preview: fallbackPreviewStep })
              }
            }
          }
          return fallback
        })
      }
    }

    event = {
      type: 'cli',
      payload: {},
      get: vi.fn()
    } as unknown as IncomingEvent
  })

  // The handlers the process had before a test installed its own: a preview owns the stop of the
  // process, and every test loads a fresh module, so each would otherwise leave a handler behind.
  const signals = ['SIGINT', 'SIGTERM'] as const
  let before: Record<string, Function[]>

  beforeEach(() => {
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    signals.forEach((signal) => {
      process.listeners(signal).filter((listener) => !before[signal].includes(listener)).forEach((listener) => process.off(signal, listener as () => void))
    })
  })

  it('should spawn file if valid filename is provided', async () => {
    event.get = vi.fn().mockReturnValue('foo.ts')
    basePath.mockReturnValue('/my/path/foo.ts')
    pathExistsSync.mockReturnValue(true)

    const cmd = new PreviewCommand(context)
    await cmd.handle(event)

    expect(basePath).toHaveBeenCalledWith('foo.ts')
    expect(pathExistsSync).toHaveBeenCalledWith('/my/path/foo.ts')
    expect(spawnMock).toHaveBeenCalledWith('node', ['foo.ts'], {
      stdio: 'inherit',
      cwd: '/my/path'
    })
  })

  it('previews the target that matched, and starts what it named', async () => {
    event.get = vi.fn().mockReturnValue(undefined)
    pathExistsSync.mockReturnValue(false)

    const cmd = new PreviewCommand(context)
    await cmd.handle(event)

    expect(previewStep).toHaveBeenCalledWith(event)
    expect(spawnMock).toHaveBeenCalledWith('node', ['/build/preview.mjs'], {
      stdio: 'inherit',
      cwd: undefined
    })
  })

  it('previews the fallback target when nothing else matched', async () => {
    context.blueprint.get = vi.fn((key: string, fallback?: unknown) => {
      if (key === 'stone.builder.builders') {
        return {
          react: { target: 'react', priority: 10, match: () => false, previewEntry: () => '/build/preview.mjs', resolver: () => ({ preview: previewStep }) },
          server: { target: 'server', priority: 100, match: () => true, previewEntry: () => '/dist/index.mjs', resolver: () => ({ preview: fallbackPreviewStep }) }
        }
      }
      return fallback
    })

    event.get = vi.fn().mockReturnValue(undefined)
    pathExistsSync.mockReturnValue(false)

    const cmd = new PreviewCommand(context)
    await cmd.handle(event)

    expect(fallbackPreviewStep).toHaveBeenCalledWith(event)
    expect(spawnMock).toHaveBeenCalledWith('node', ['/dist/index.mjs'], {
      stdio: 'inherit',
      cwd: undefined
    })
  })

  it('stops the server on a signal, waits for it, and ends with 0 without mirroring its status', async () => {
    // A preview is a server that runs until someone stops it. Leaving before it is gone would leave it
    // running without a parent, and mirroring its status would end a stop that was asked for with
    // whatever the server answers it with.
    const server: any = new EventEmitter()
    server.exitCode = null
    server.signalCode = null
    server.kill = vi.fn(() => true)
    spawnMock.mockReturnValue(server)
    event.get = vi.fn().mockReturnValue(undefined)
    pathExistsSync.mockReturnValue(false)
    const exit = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    await new PreviewCommand(context).handle(event)
    process.emit('SIGINT')

    expect(server.kill).toHaveBeenCalledWith('SIGTERM')
    expect(exit).not.toHaveBeenCalled()

    server.exitCode = 143
    server.emit('exit', 143, null)

    await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(0) })
    expect(exit).toHaveBeenCalledTimes(1)
  })

  it('mirrors the status of a server that ends on its own', async () => {
    const server: any = new EventEmitter()
    server.exitCode = null
    server.signalCode = null
    spawnMock.mockReturnValue(server)
    event.get = vi.fn().mockReturnValue(undefined)
    pathExistsSync.mockReturnValue(false)
    const exit = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    await new PreviewCommand(context).handle(event)
    server.emit('exit', 7, null)

    expect(exit).toHaveBeenCalledWith(7)
  })

  it('should define correct CLI metadata', () => {
    expect(previewCommandOptions.name).toBe('preview')
    expect(previewCommandOptions.alias).toBe('p')
    expect(previewCommandOptions.args).toEqual(['[filename]'])
    expect(previewCommandOptions.desc).toBe('Run project in preview mode')
  })

  it('should apply yargs options with casting', () => {
    const mockYargs = {
      positional: vi.fn().mockReturnThis(),
      option: vi.fn().mockReturnThis()
    }

    const fn = previewCommandOptions.options as ((args: Argv<any>) => Argv<any>)
    const result = fn(mockYargs as any)

    expect(mockYargs.positional).toHaveBeenCalledWith('filename', {
      type: 'string',
      desc: 'file path to preview'
    })

    expect(mockYargs.option).toHaveBeenCalledWith('target', {
      alias: 't',
      type: 'string',
      desc: 'app target to preview',
      choices: ['server', 'react']
    })

    expect(result).toBe(mockYargs)
  })
})

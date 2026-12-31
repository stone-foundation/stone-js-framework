// Mocks
vi.mock('../../dist/index.js', () => ({
  stoneCliBlueprint: 'cli-blueprint'
}))

const run = vi.fn()
const configure = vi.fn(function (this: any, handler: Function) {
  handler({ set: vi.fn().mockReturnThis() })
  return this
})

vi.mock('@stone-js/core', () => ({
  stoneApp: vi.fn(() => ({ run, configure })),
  stoneBlueprint: 'core-blueprint'
}))

vi.mock('@stone-js/node-cli-adapter', () => ({
  nodeConsoleAdapterBlueprint: 'adapter-blueprint',
  MetaCommandRouterEventHandler: 'meta-event-handler'
}))

describe('stone.mjs (CLI entrypoint)', () => {
  let exitSpy: any

  beforeEach(() => {
    vi.resetModules()
    exitSpy = vi.spyOn(process, 'exit').mockReturnValue(0 as unknown as never)
  })

  afterEach(() => {
    vi.clearAllMocks()
    exitSpy.mockRestore()
  })

  it('should run CLI app with all blueprints and event handler', async () => {
    await import('../../bin/stone.mjs')

    expect(configure).toHaveBeenCalled()
    expect(run).toHaveBeenCalled()
    expect(exitSpy).not.toHaveBeenCalled()
  })

  it('should handle errors and exit with code 1', async () => {
    vi.mocked(run).mockRejectedValueOnce(new Error('Fake CLI error'))
    await import('../../bin/stone.mjs')
    expect(exitSpy).toHaveBeenCalledWith(1)
  })

  describe('signals', () => {
    const SHUTDOWN_OWNER = Symbol.for('@stone-js/cli.shutdownOwner')
    let listeners: Map<string, Function>

    const attach = async (): Promise<void> => {
      listeners = new Map()
      vi.spyOn(process, 'on').mockImplementation(((event: string, cb: Function) => {
        listeners.set(event, cb)
        return process
      }) as any)

      await import('../../bin/stone.mjs')
    }

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('exits on %s when no command is shutting itself down', async (signal) => {
      await attach()
      vi.spyOn(process, 'listeners').mockReturnValue([])

      expect(process.on).toHaveBeenCalledWith(signal, expect.any(Function))

      listeners.get(signal)?.()
      expect(exitSpy).toHaveBeenCalledWith(0)
    })

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('does not exit first on %s when a command owns the shutdown (it would orphan what it supervises)', async (signal) => {
      await attach()
      const owner = Object.assign(() => {}, { [SHUTDOWN_OWNER]: true })
      vi.spyOn(process, 'listeners').mockReturnValue([listeners.get(signal) as any, owner])

      listeners.get(signal)?.()

      expect(exitSpy).not.toHaveBeenCalled()
    })

    it('exits when the owner is gone: a second signal is an impatient user', async () => {
      await attach()
      vi.spyOn(process, 'listeners').mockReturnValue([listeners.get('SIGINT') as any])

      listeners.get('SIGINT')?.()

      expect(exitSpy).toHaveBeenCalledWith(0)
    })
  })
})

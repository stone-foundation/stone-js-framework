// Mocks
const listenForShutdown = vi.fn()

vi.mock('../../dist/index.js', () => ({
  stoneCliBlueprint: 'cli-blueprint',
  listenForShutdown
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

  it('hands the signals to the shutdown handling before anything runs', async () => {
    // What a signal does is decided and tested in `src/shutdown.ts`, and proven on a real process in
    // `tests/process/signals.spec.ts`. The entry point only has to install it first, so a build that is
    // interrupted at any moment ends the way an interrupted build does.
    const order: string[] = []
    listenForShutdown.mockImplementationOnce(() => { order.push('listen') })
    vi.mocked(run).mockImplementationOnce(async () => { order.push('run') })

    await import('../../bin/stone.mjs')

    expect(order).toEqual(['listen', 'run'])
  })
})

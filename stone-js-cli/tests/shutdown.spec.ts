// @vitest-environment node
import { spawn } from 'node:child_process'

const signals = ['SIGINT', 'SIGTERM'] as const

describe('shutdown', () => {
  let shutdown: typeof import('../src/shutdown')
  let exit: ReturnType<typeof vi.spyOn>
  let before: Record<string, Function[]>

  beforeEach(async () => {
    // Which command owns the stop is module state, so every test starts from a fresh module. The
    // handlers are real, and `process.exit` is the only thing replaced: ending the runner would end the suite.
    vi.resetModules()
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))
    exit = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))
    shutdown = await import('../src/shutdown')
  })

  afterEach(() => {
    exit.mockRestore()
    signals.forEach((signal) => {
      process.listeners(signal).filter((listener) => !before[signal].includes(listener)).forEach((listener) => process.off(signal, listener as () => void))
    })
  })

  describe('listenForShutdown', () => {
    it.each([
      ['SIGINT', 130],
      ['SIGTERM', 143]
    ] as const)('ends the process with 128 plus the signal number on %s: %i', (signal, code) => {
      shutdown.listenForShutdown()

      process.emit(signal)

      expect(exit).toHaveBeenCalledWith(code)
    })

    it('installs its handlers once, however many times it is called', () => {
      shutdown.listenForShutdown()
      shutdown.listenForShutdown()
      shutdown.listenForShutdown()

      signals.forEach((signal) => {
        expect(process.listeners(signal).length - before[signal].length).toBe(1)
      })
    })
  })

  describe('ownShutdown', () => {
    it.each(signals)('stops what the command started on %s, waits for it, and leaves with 0', async (signal) => {
      let stopped = false
      let finish: () => void = () => {}
      shutdown.ownShutdown(async () => {
        await new Promise<void>((resolve) => { finish = resolve })
        stopped = true
      })

      process.emit(signal)

      // Still stopping: the process must not leave before what it started is gone.
      expect(exit).not.toHaveBeenCalled()

      finish()

      await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(0) })
      expect(stopped).toBe(true)
    })

    it('installs the handlers itself, so a command never depends on the entry point having done it', () => {
      shutdown.ownShutdown(() => {})

      signals.forEach((signal) => {
        expect(process.listeners(signal).length - before[signal].length).toBe(1)
      })
    })

    it('leaves with 1 when stopping failed, because 0 would say it went well', async () => {
      shutdown.ownShutdown(() => { throw new Error('the server would not stop') })

      process.emit('SIGTERM')

      await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(1) })
    })

    it('ignores a second signal while it is stopping, instead of leaving what it started behind', async () => {
      let finish: () => void = () => {}
      const stop = vi.fn(async () => { await new Promise<void>((resolve) => { finish = resolve }) })
      shutdown.ownShutdown(stop)

      process.emit('SIGINT')
      process.emit('SIGINT')
      process.emit('SIGTERM')

      expect(stop).toHaveBeenCalledTimes(1)
      expect(exit).not.toHaveBeenCalled()

      finish()
      await vi.waitFor(() => { expect(exit).toHaveBeenCalledTimes(1) })
      expect(exit).toHaveBeenCalledWith(0)
    })
  })

  describe('stopChild', () => {
    const children: Array<ReturnType<typeof spawn>> = []

    afterEach(() => {
      children.splice(0).forEach((child) => child.kill('SIGKILL'))
    })

    /** A real process that says when it is ready to be signalled. */
    const start = async (source: string): Promise<ReturnType<typeof spawn>> => {
      const child = spawn(process.execPath, ['-e', source], { stdio: ['ignore', 'pipe', 'inherit'] })
      children.push(child)
      await new Promise<void>((resolve) => child.stdout?.once('data', () => resolve()))
      return child
    }

    it('waits for a child that exits when asked', async () => {
      const child = await start("process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000); console.log('ready')")

      await shutdown.stopChild(child)

      expect(child.exitCode).toBe(0)
    })

    it('kills a child that ignores the request, once the time is up', async () => {
      const child = await start("process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log('ready')")

      await shutdown.stopChild(child, 200)

      await vi.waitFor(() => { expect(child.signalCode).toBe('SIGKILL') })
    })

    it('has nothing to do for a child that is already gone', async () => {
      const child = await start("console.log('ready'); setTimeout(() => process.exit(3), 10)")
      await new Promise((resolve) => child.once('exit', resolve))

      await expect(shutdown.stopChild(child)).resolves.toBeUndefined()
    })

    it('has nothing to do for a child that a signal already ended', async () => {
      const child = await start("setInterval(() => {}, 1000); console.log('ready')")
      child.kill('SIGKILL')
      await new Promise((resolve) => child.once('exit', resolve))

      await expect(shutdown.stopChild(child)).resolves.toBeUndefined()
    })
  })
})

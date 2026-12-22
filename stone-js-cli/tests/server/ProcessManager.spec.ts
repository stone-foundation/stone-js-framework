import { EventEmitter } from 'node:events'

const spawnMock = vi.fn()

vi.mock('cross-spawn', () => ({ default: (...args: any[]) => spawnMock(...args) }))

/**
 * A controllable fake child process: an EventEmitter with kill()/exitCode/killed,
 * so tests can simulate exits deterministically.
 */
class FakeChild extends EventEmitter {
  exitCode: number | null = null
  signalCode: string | null = null
  killed = false
  kill = vi.fn((_signal?: string) => { this.killed = true; return true })

  simulateExit (code: number | null = 0, signal: string | null = null): void {
    this.exitCode = code
    this.signalCode = signal
    this.emit('exit', code, signal)
  }
}

describe('ProcessManager', () => {
  let ProcessManager: any
  // The handlers the process had before a test installed its own, so none outlives the test.
  const signals = ['SIGINT', 'SIGTERM'] as const
  let before: Record<string, Function[]>

  beforeEach(async () => {
    vi.clearAllMocks()
    // A fresh `shutdown` module too: which command owns the stop is module state.
    vi.resetModules()
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))
    ProcessManager = (await import('../../src/server/ProcessManager')).ProcessManager
  })

  afterEach(() => {
    signals.forEach((signal) => {
      process.listeners(signal).filter((listener) => !before[signal].includes(listener)).forEach((listener) => process.off(signal, listener as () => void))
    })
  })

  it('starts a child with the given command and args', () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)

    const pm = ProcessManager.create({ command: 'node', args: ['server.mjs'] })
    pm.start()

    expect(spawnMock).toHaveBeenCalledWith('node', ['server.mjs'], { stdio: 'inherit' })
    expect(pm.running).toBe(true)
  })

  it('invokes onExit when the child exits on its own', () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)
    const onExit = vi.fn()

    const pm = ProcessManager.create({ command: 'node', args: [], onExit })
    pm.start()
    child.simulateExit(3)

    expect(onExit).toHaveBeenCalledWith(3, null)
  })

  it('tells onExit which signal ended the child, since a signal leaves no exit code', () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)
    const onExit = vi.fn()

    const pm = ProcessManager.create({ command: 'node', args: [], onExit })
    pm.start()
    child.simulateExit(null, 'SIGKILL')

    expect(onExit).toHaveBeenCalledWith(null, 'SIGKILL')
  })

  it('restart waits for the old child to exit before spawning a new one', async () => {
    const first = new FakeChild()
    const second = new FakeChild()
    spawnMock.mockReturnValueOnce(first).mockReturnValueOnce(second)
    const onExit = vi.fn()

    const pm = ProcessManager.create({ command: 'node', args: [], onExit })
    pm.start()

    const restart = pm.restart()
    expect(first.kill).toHaveBeenCalledWith('SIGTERM')
    // Old child has not exited yet → new child not spawned.
    expect(spawnMock).toHaveBeenCalledTimes(1)

    first.simulateExit(0)
    await restart

    expect(spawnMock).toHaveBeenCalledTimes(2)
    // onExit must NOT fire for a managed restart.
    expect(onExit).not.toHaveBeenCalled()
  })

  it('force-kills the child with SIGKILL if it does not exit within the timeout', async () => {
    vi.useFakeTimers()
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)

    const pm = ProcessManager.create({ command: 'node', args: [], killTimeout: 1000 })
    pm.start()

    const stopping = pm.stop()
    expect(child.kill).toHaveBeenCalledWith('SIGTERM')

    await vi.advanceTimersByTimeAsync(1000)
    await stopping

    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
    vi.useRealTimers()
  })

  it('is a no-op once stopped', async () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)

    const pm = ProcessManager.create({ command: 'node', args: [] })
    pm.start()
    child.exitCode = 0 // already exited
    await pm.stop()
    spawnMock.mockClear()

    await pm.restart()
    pm.start()
    expect(spawnMock).not.toHaveBeenCalled()
    expect(pm.running).toBe(false)
  })

  it('runs the child in the directory it is given', () => {
    spawnMock.mockReturnValue(new FakeChild())

    ProcessManager.create({ command: 'node', args: ['server.mjs'], cwd: '/some/project' }).start()

    expect(spawnMock).toHaveBeenCalledWith('node', ['server.mjs'], { stdio: 'inherit', cwd: '/some/project' })
  })

  it.each(['SIGINT', 'SIGTERM'] as const)('stops the child on %s, and leaves only once it is gone, with 0', async (signal) => {
    // It owns the stop of the process: the entry point's handler would end the process at once and
    // leave the child running, which is the orphan this prevents.
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))

    ProcessManager.create({ command: 'node', args: [] }).start()
    process.emit(signal)

    expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    expect(exitSpy).not.toHaveBeenCalled()

    child.simulateExit(0)

    await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })
    exitSpy.mockRestore()
  })

  it('does not report the child exit as a crash while it is being stopped', async () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((): never => undefined as never))
    const onExit = vi.fn()

    ProcessManager.create({ command: 'node', args: [], onExit }).start()
    process.emit('SIGTERM')
    child.simulateExit(0)

    await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })
    // `onExit` mirrors a child that ended on its own, and would have ended the CLI with the child's code.
    expect(onExit).not.toHaveBeenCalled()
    exitSpy.mockRestore()
  })
})

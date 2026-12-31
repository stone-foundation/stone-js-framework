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
  // Signal handlers are real: the shutdown module installs them, so none may outlive its test. The
  // `exit` handler is recorded and never installed (a real one would outlive its test), and the
  // supervisor is exercised with real signals in stoneDevShutdown.spec.ts.
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  let before: Record<string, Function[]>
  let onceSpy: any

  beforeEach(async () => {
    vi.clearAllMocks()
    // A fresh `shutdown` module too: which command owns the stop is module state.
    vi.resetModules()
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))
    onceSpy = vi.spyOn(process, 'once').mockImplementation((() => process) as any)
    ProcessManager = (await import('../../src/server/ProcessManager')).ProcessManager
  })

  afterEach(() => {
    onceSpy.mockRestore()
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

  it('force-kills the child with SIGKILL if it does not exit within the timeout, and waits for it to be gone', async () => {
    vi.useFakeTimers()
    const child = new FakeChild()
    child.kill.mockImplementation((signal?: string) => {
      child.killed = true
      // The child ignores SIGTERM; SIGKILL cannot be ignored.
      if (signal === 'SIGKILL') { child.simulateExit(null) }
      return true
    })
    spawnMock.mockReturnValue(child)

    const pm = ProcessManager.create({ command: 'node', args: [], killTimeout: 1000 })
    pm.start()

    let stopped = false
    const stopping = pm.stop().then(() => { stopped = true })
    expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    expect(child.kill).not.toHaveBeenCalledWith('SIGKILL')

    await vi.advanceTimersByTimeAsync(999)
    expect(stopped).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await stopping

    expect(child.kill).toHaveBeenCalledWith('SIGKILL')
    expect(stopped).toBe(true)
    vi.useRealTimers()
  })

  it('does not wait for ever on a process that never reports its death after SIGKILL', async () => {
    vi.useFakeTimers()
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)

    const pm = ProcessManager.create({ command: 'node', args: [], killTimeout: 1000 })
    pm.start()

    const stopping = pm.stop()
    await vi.advanceTimersByTimeAsync(1000)
    expect(child.kill).toHaveBeenCalledWith('SIGKILL')

    await vi.advanceTimersByTimeAsync(1000)
    await stopping
    vi.useRealTimers()
  })

  it('a stop that arrives during a restart waits for the old child instead of finding nothing to stop', async () => {
    const first = new FakeChild()
    spawnMock.mockReturnValueOnce(first)

    const pm = ProcessManager.create({ command: 'node', args: [] })
    pm.start()

    const restarting = pm.restart()
    let stopped = false
    const stopping = pm.stop().then(() => { stopped = true })

    await Promise.resolve()
    expect(first.kill).toHaveBeenCalledTimes(1)
    expect(stopped).toBe(false)

    first.simulateExit(0)
    await Promise.all([restarting, stopping])

    expect(stopped).toBe(true)
    // Stopped for good: the restart does not bring a new child back.
    expect(spawnMock).toHaveBeenCalledTimes(1)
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

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('stops the child on %s, and leaves only once it is gone, with 0', async (signal) => {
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

  describe('shutdown', () => {
    const handlersOf = (spy: any, name: string): Function[] => {
      return spy.mock.calls.filter(([event]: [string]) => event === name).map(([, handler]: [string, Function]) => handler)
    }

    it('kills a child that is still running when the process leaves for any other reason', () => {
      const running = new FakeChild()
      const finished = new FakeChild()
      spawnMock.mockReturnValueOnce(finished).mockReturnValueOnce(running)

      ProcessManager.create({ command: 'node', args: [] }).start()
      finished.simulateExit(0)
      ProcessManager.create({ command: 'node', args: [] }).start()

      const [leaveFirst, leaveSecond] = handlersOf(onceSpy, 'exit').slice(-2)
      leaveFirst()
      leaveSecond()

      // Only what is still running, and only what a manager started.
      expect(finished.kill).not.toHaveBeenCalled()
      expect(running.kill).toHaveBeenCalledWith('SIGKILL')
    })

    it('never raises on the way out, and a child that cannot be killed does not spare the others', () => {
      // An `exit` handler that throws turns the way the process was leaving into an uncaught exception.
      const unkillable = new FakeChild()
      unkillable.kill = vi.fn(() => { throw new TypeError('child.kill is not a function') })
      const running = new FakeChild()
      spawnMock.mockReturnValueOnce(unkillable).mockReturnValueOnce(running)

      const first = ProcessManager.create({ command: 'node', args: [] })
      first.start()
      const second = ProcessManager.create({ command: 'node', args: [] })
      second.start()

      const [leaveFirst, leaveSecond] = handlersOf(onceSpy, 'exit').slice(-2)

      expect(() => { leaveFirst(); leaveSecond() }).not.toThrow()
      expect(unkillable.kill).toHaveBeenCalledWith('SIGKILL')
      expect(running.kill).toHaveBeenCalledWith('SIGKILL')
    })

    it('still kills a child whose stop is under way when the process is forced out', () => {
      const child = new FakeChild()
      spawnMock.mockReturnValue(child)

      const pm = ProcessManager.create({ command: 'node', args: [] })
      pm.start()
      void pm.stop()
      expect(child.kill).toHaveBeenCalledWith('SIGTERM')

      handlersOf(onceSpy, 'exit').slice(-1)[0]()

      expect(child.kill).toHaveBeenCalledWith('SIGKILL')
      child.simulateExit(null)
    })
  })
})

import { EventEmitter } from 'node:events'

const spawnMock = vi.fn()

vi.mock('cross-spawn', () => ({ default: (...args: any[]) => spawnMock(...args) }))

/**
 * A controllable fake child process: an EventEmitter with kill()/exitCode/killed,
 * so tests can simulate exits deterministically.
 */
class FakeChild extends EventEmitter {
  exitCode: number | null = null
  killed = false
  kill = vi.fn((_signal?: string) => { this.killed = true; return true })

  simulateExit (code: number | null = 0): void {
    this.exitCode = code
    this.emit('exit', code)
  }
}

describe('ProcessManager', () => {
  let ProcessManager: any
  // The handlers are recorded and never installed: a real one would outlive its test, and the
  // supervisor is exercised with real signals in stoneDevShutdown.spec.ts.
  let onceSpy: any

  beforeEach(async () => {
    vi.clearAllMocks()
    onceSpy = vi.spyOn(process, 'once').mockImplementation((() => process) as any)
    ProcessManager = (await import('../../src/server/ProcessManager')).ProcessManager
  })

  afterEach(() => {
    onceSpy.mockRestore()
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

    expect(onExit).toHaveBeenCalledWith(3)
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

  it('tears down the child on SIGINT', async () => {
    const child = new FakeChild()
    spawnMock.mockReturnValue(child)
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((): never => undefined as never)

    const pm = ProcessManager.create({ command: 'node', args: [] })
    pm.start()

    const sigint = onceSpy.mock.calls.find(([sig]: [string]) => sig === 'SIGINT')?.[1] as (() => void) | undefined
    expect(sigint).toBeTypeOf('function')
    sigint?.()
    child.simulateExit(0)

    expect(child.kill).toHaveBeenCalled()
    // The handler exits asynchronously (`stop().finally(() => process.exit(0))`); wait for it
    // while the spy is still active, otherwise the real process.exit fires after the test.
    await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })
    exitSpy.mockRestore()
  })

  describe('shutdown', () => {
    const handlersOf = (spy: any, name: string): Function[] => {
      return spy.mock.calls.filter(([event]: [string]) => event === name).map(([, handler]: [string, Function]) => handler)
    }

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('stops the child on %s, and leaves once it is gone', async (signal) => {
      const child = new FakeChild()
      spawnMock.mockReturnValue(child)
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation((): never => undefined as never)

      ProcessManager.create({ command: 'node', args: [] }).start()
      handlersOf(onceSpy, signal)[0]()

      expect(child.kill).toHaveBeenCalledWith('SIGTERM')
      // The parent leaves once the child is gone, not before.
      expect(exitSpy).not.toHaveBeenCalled()
      child.simulateExit(0)
      await vi.waitFor(() => { expect(exitSpy).toHaveBeenCalledWith(0) })

      exitSpy.mockRestore()
    })

    it('marks its handler as the owner of the shutdown, which tells the entry point not to exit first', () => {
      spawnMock.mockReturnValue(new FakeChild())

      ProcessManager.create({ command: 'node', args: [] }).start()

      const owner = Symbol.for('@stone-js/cli.shutdownOwner')
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        expect((handlersOf(onceSpy, signal)[0] as any)[owner]).toBe(true)
      }
    })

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

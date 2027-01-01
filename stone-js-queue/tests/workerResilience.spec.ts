import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { Worker } from '../src/Worker'
import { QueueServiceProvider } from '../src/QueueServiceProvider'
import { JobRegistry } from '../src/JobRegistry'
import { QueueManager } from '../src/QueueManager'
import { MemoryQueue } from '../src/drivers/MemoryQueue'
import type { Job, QueueConnection } from '../src/declarations'

let connections = 0

/** What the store does when its backend has a bad moment: the first `failures` calls to a method throw. */
class FlakyConnection implements QueueConnection {
  readonly inner: MemoryQueue
  readonly name: string
  readonly calls = { reserve: 0, release: 0, fail: 0 }

  constructor (private readonly failing: Partial<Record<'reserve' | 'release' | 'fail', number>>) {
    this.name = `flaky-${++connections}`
    this.inner = MemoryQueue.create({ name: this.name })
  }

  private async through<T>(method: 'reserve' | 'release' | 'fail', run: () => Promise<T>): Promise<T> {
    this.calls[method] += 1
    if (this.calls[method] <= (this.failing[method] ?? 0)) { throw new Error(`${method} unavailable (call ${this.calls[method]})`) }
    return await run()
  }

  dispatch: QueueConnection['dispatch'] = async (...args) => await this.inner.dispatch(...args)
  later: QueueConnection['later'] = async (...args) => await this.inner.later(...args)
  reserve = async (queue?: string): Promise<Job | undefined> => await this.through('reserve', async () => await this.inner.reserve(queue))
  ack = async (job: Job): Promise<void> => await this.inner.ack(job)
  release = async (job: Job, delay?: number): Promise<void> => await this.through('release', async () => await this.inner.release(job, delay))
  fail = async (job: Job, error: Error): Promise<void> => await this.through('fail', async () => await this.inner.fail(job, error))
  size = async (queue?: string): Promise<number> => await this.inner.size(queue)
  clear = async (queue?: string): Promise<void> => await this.inner.clear(queue)
}

/** A worker whose waits are recorded and instant, so a test can read the back-off without waiting for it. */
class RecordingWorker extends Worker {
  readonly waits: number[] = []
  onWait: (ms: number) => void = () => {}

  protected async sleep (ms: number): Promise<void> {
    this.waits.push(ms)
    this.onWait(ms)
  }
}

const logger = (): any => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() })

function boot (failing: Partial<Record<'reserve' | 'release' | 'fail', number>>, log: any = logger()): {
  conn: FlakyConnection
  registry: JobRegistry
  worker: RecordingWorker
} {
  const conn = new FlakyConnection(failing)
  const manager = QueueManager.create(conn.name).register(conn.name, conn)
  const registry = JobRegistry.create()
  return { conn, registry, worker: new RecordingWorker(manager, registry, log) }
}

describe('a worker whose store has a bad moment', () => {
  it('survives errors on reserve, backs off with a growing bounded wait, and then does the work', async () => {
    const log = logger()
    const { conn, registry, worker } = boot({ reserve: 5 }, log)
    const done = vi.fn(async () => { worker.stop() })
    registry.register('send', done)
    await conn.dispatch('send', { to: 'a' })

    await worker.run({ sleep: 1000 })

    expect(done).toHaveBeenCalledTimes(1)
    expect(conn.calls.reserve).toBe(6)
    // One wait per failure, doubling from the idle interval and capped at 30 s; the work then ran.
    expect(worker.waits).toEqual([1000, 2000, 4000, 8000, 16000])
    expect(log.error).toHaveBeenCalledTimes(5)
    expect(log.error.mock.calls[0][0]).toMatch(/queue worker/i)
    expect(JSON.stringify(log.error.mock.calls[0])).toContain('reserve unavailable')
  })

  it('never waits more than 30 seconds, however long the store stays down', async () => {
    const { worker } = boot({ reserve: Infinity })
    worker.onWait = () => { if (worker.waits.length === 12) { worker.stop() } }

    await worker.run({ sleep: 1000 })

    expect(worker.waits.slice(0, 6)).toEqual([1000, 2000, 4000, 8000, 16000, 30000])
    expect(Math.max(...worker.waits)).toBe(30000)
  })

  it('starts the back-off over once the store answers again', async () => {
    const { conn, registry, worker } = boot({ reserve: 2 })
    registry.register('send', async () => {})
    await conn.dispatch('send', {})
    // After the recovery the queue is empty: the idle wait is the plain interval, not a back-off.
    worker.onWait = () => { if (worker.waits.length === 3) { worker.stop() } }

    await worker.run({ sleep: 1000 })

    expect(worker.waits).toEqual([1000, 2000, 1000])
  })

  it('survives a store that cannot release or fail a job, and keeps consuming', async () => {
    const log = logger()
    const { conn, registry, worker } = boot({ release: 1, fail: 1 }, log)
    const good = vi.fn(async () => { worker.stop() })
    registry.register('bad', async () => { throw new Error('boom') })
    registry.register('good', good)
    // The first job's retry cannot be recorded, the second job's failure cannot be recorded.
    await conn.dispatch('bad', {}, { maxAttempts: 2 })
    await conn.dispatch('bad', {}, { maxAttempts: 1 })
    await conn.dispatch('good', {})

    await worker.run({ sleep: 10 })

    expect(good).toHaveBeenCalledTimes(1)
    expect(log.error).toHaveBeenCalledTimes(2)
  })

  it('stops when asked, even in the middle of a back-off', async () => {
    const { worker } = boot({ reserve: Infinity })
    worker.onWait = () => { worker.stop() }

    await expect(worker.run({ sleep: 1000 })).resolves.toBeUndefined()

    expect(worker.waits).toEqual([1000])
    expect(worker.isRunning()).toBe(false)
  })

  it('does not wait after an error when it was asked to stop while the error happened', async () => {
    const log = logger()
    const { conn, registry, worker } = boot({ release: 1 }, log)
    registry.register('bad', async () => { worker.stop(); throw new Error('boom') })
    await conn.dispatch('bad', {}, { maxAttempts: 2 })

    await worker.run({ sleep: 1000 })

    expect(log.error).toHaveBeenCalledTimes(1)
    expect(worker.waits).toEqual([])
  })

  it('stops a worker that is idle on a long wait at once, not when the wait is over', async () => {
    const manager = QueueManager.create('idle').register('idle', MemoryQueue.create({ name: 'idle-worker' }))
    const worker = Worker.create(manager, JobRegistry.create())

    const running = worker.run({ sleep: 60_000 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const started = Date.now()
    worker.stop()
    await running

    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('works without a logger, the failure is still survived', async () => {
    const conn = new FlakyConnection({ reserve: 1 })
    const manager = QueueManager.create(conn.name).register(conn.name, conn)
    const registry = JobRegistry.create()
    const worker = new RecordingWorker(manager, registry)
    registry.register('send', async () => { worker.stop() })
    await conn.dispatch('send', {})

    await worker.run({ sleep: 5 })

    expect(worker.waits).toEqual([5])
  })

  it('reports to the logger of the container, when the provider built the worker', async () => {
    const log = logger()
    const container = Container.create()
    container.instance('blueprint', Config.create({ stone: { queue: {} } }))
    container.instance('logger', log)
    new QueueServiceProvider(container as any).register()

    const conn = new FlakyConnection({ reserve: 1 })
    container.make<QueueManager>(QueueManager).register(conn.name, conn)
    const worker = container.make<Worker>('worker')
    container.make<JobRegistry>('jobRegistry').register('send', async () => { worker.stop() })
    await conn.dispatch('send', {})
    vi.spyOn(worker as any, 'sleep').mockImplementation(async () => {})

    await worker.run({ sleep: 5, connection: conn.name })

    expect(log.error).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(log.error.mock.calls[0])).toContain('reserve unavailable')
  })
})

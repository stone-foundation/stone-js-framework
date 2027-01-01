import { backoffDelay } from './utils'
import { JobRegistry } from './JobRegistry'
import { QueueManager } from './QueueManager'
import { DEFAULT_QUEUE } from './declarations'
import type { ILogger } from '@stone-js/core'

/** The longest a worker waits before asking a store that keeps failing again, in milliseconds. */
const MAX_BACKOFF_MS = 30_000

/**
 * Options for running the {@link Worker}.
 */
export interface WorkerRunOptions {
  /** The queues to consume, in priority order (defaults to `['default']`). */
  queues?: string[]
  /** The connection to consume from (defaults to the manager's default). */
  connection?: string
  /**
   * Milliseconds to sleep when every queue is empty (defaults to 1000). It is also the first wait
   * after the store fails: each further failure in a row doubles it, up to 30 seconds.
   */
  sleep?: number
}

/**
 * The long-running queue consumer.
 *
 * It reserves the next job, resolves its handler from the {@link JobRegistry}, runs it, and
 * acknowledges it; on failure it retries with linear backoff up to `maxAttempts`, then dead-letters.
 * On serverless there is no worker: the provider adapter invokes per message and routes to the same
 * registry.
 *
 * A long-running consumer outlives the bad moments of the thing it consumes from. When the store
 * itself fails (a Redis that restarts, a network that drops) {@link run} writes the error to the
 * log, waits (doubling up to 30 seconds) and asks again; it ends only when {@link stop} is called,
 * which also cuts a wait short.
 */
export class Worker {
  private running = false
  private wake?: () => void

  /**
   * Create a Worker.
   *
   * @param manager - The queue manager.
   * @param registry - The job handler registry.
   * @param logger - Where a store failure is reported, when one is bound.
   * @returns A new worker.
   */
  static create (manager: QueueManager, registry: JobRegistry, logger?: ILogger): Worker {
    return new this(manager, registry, logger)
  }

  /**
   * @param manager - The queue manager.
   * @param registry - The job handler registry.
   * @param logger - Where a store failure is reported, when one is bound.
   */
  constructor (
    private readonly manager: QueueManager,
    private readonly registry: JobRegistry,
    private readonly logger: ILogger | undefined = undefined
  ) {}

  /**
   * Reserve and process one job from a queue.
   *
   * @param queue - The queue to consume.
   * @param connection - The connection name.
   * @returns True when a job was processed, false when the queue was empty.
   */
  async processNext (queue: string = DEFAULT_QUEUE, connection?: string): Promise<boolean> {
    const conn = this.manager.connection(connection)
    const job = await conn.reserve(queue)
    if (job === undefined) { return false }

    try {
      const handler = this.registry.resolve(job.name)
      await handler(job.payload, job)
      await conn.ack(job)
    } catch (error: any) {
      if (job.attempts >= job.maxAttempts) {
        await conn.fail(job, error instanceof Error ? error : new Error(String(error)))
      } else {
        await conn.release(job, backoffDelay(job))
      }
    }

    return true
  }

  /**
   * Drain every currently-ready job across the given queues (one pass).
   *
   * @param queues - The queues to drain.
   * @param connection - The connection name.
   * @returns The number of jobs processed.
   */
  async drain (queues: string[] = [DEFAULT_QUEUE], connection?: string): Promise<number> {
    let processed = 0
    for (const queue of queues) {
      while (await this.processNext(queue, connection)) { processed += 1 }
    }
    return processed
  }

  /**
   * Run the consume loop until {@link stop} is called.
   *
   * An error from the store (reserving, releasing or failing a job) does not end the loop: it is
   * logged, the worker waits (the idle interval, doubling for every failure in a row, at most 30
   * seconds) and asks again. The first pass that works starts the count over.
   *
   * @param options - Run options.
   */
  async run (options: WorkerRunOptions = {}): Promise<void> {
    const queues = options.queues ?? [DEFAULT_QUEUE]
    const idle = options.sleep ?? 1000
    let failures = 0
    this.running = true

    while (this.running) {
      try {
        const processed = await this.drainWhileRunning(queues, options.connection)
        failures = 0
        if (this.running && processed === 0) {
          await this.sleep(idle)
        }
      } catch (error: any) {
        failures += 1
        const wait = Math.min(idle * 2 ** (failures - 1), MAX_BACKOFF_MS)

        this.logger?.error('[@stone-js/queue] the queue worker could not reach its store, and will try again', {
          connection: options.connection,
          queues,
          failures,
          retryInMs: wait,
          reason: error?.message
        })

        if (this.running) { await this.sleep(wait) }
      }
    }
  }

  /**
   * Stop the consume loop, and cut short the wait it may be in.
   */
  stop (): void {
    this.running = false
    this.wake?.()
  }

  /**
   * Whether the worker is currently running.
   *
   * @returns True while the loop is active.
   */
  isRunning (): boolean {
    return this.running
  }

  /**
   * Drain the queues once, stopping early if the worker is stopped mid-pass.
   *
   * @param queues - The queues to drain.
   * @param connection - The connection name.
   * @returns The number of jobs processed.
   */
  private async drainWhileRunning (queues: string[], connection?: string): Promise<number> {
    let processed = 0
    for (const queue of queues) {
      while (this.running && await this.processNext(queue, connection)) { processed += 1 }
    }
    return processed
  }

  /**
   * Sleep for the given milliseconds, or until {@link stop} is called (extracted so it can be
   * controlled in tests).
   *
   * @param ms - Milliseconds to sleep.
   */
  protected async sleep (ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        this.wake = undefined
        resolve()
      }
      const timer = setTimeout(done, ms)
      this.wake = done
    })
  }
}

import spawn from 'cross-spawn'
import { ChildProcess } from 'node:child_process'
import { ownShutdown, stopChild } from '../shutdown'

/**
 * Options for a {@link ProcessManager}.
 */
export interface ProcessManagerOptions {
  /** The command to run (e.g. `'node'`). */
  command: string
  /** The command arguments. */
  args: string[]
  /** The directory to run the command in. Defaults to the current one. */
  cwd?: string
  /** Milliseconds to wait for a graceful exit before force-killing. Default 5000. */
  killTimeout?: number
  /**
   * Called when the supervised child exits on its own (not during a managed restart/stop).
   *
   * A child that a signal ended has no exit code: `code` is `null` and `signal` says which signal it
   * was, which is the only way to tell a server that was stopped from one that was killed.
   */
  onExit?: (code: number | null, signal: NodeJS.Signals | null) => void
}

/**
 * Supervises a single long-running child process for the dev server.
 *
 * A naive `kill(); spawn()` restart races on the listening port (the old process has not yet
 * released it → intermittent `EADDRINUSE`). This manager makes restarts deterministic: it
 * sends `SIGTERM`, **waits for the child's `exit` event** (force-killing with `SIGKILL` after a
 * timeout), and only then spawns the replacement. It also owns the stop of the process: on `SIGINT`/
 * `SIGTERM` it stops the child, waits until it is gone, and leaves with `0` (see {@link ownShutdown}),
 * so `Ctrl+C` always tears the child down instead of leaving an orphan.
 */
export class ProcessManager {
  private child?: ChildProcess
  private restarting = false
  private stopped = false
  private signalsBound = false

  /**
   * Create a ProcessManager.
   *
   * @param options - The supervisor options.
   * @returns A new ProcessManager.
   */
  static create (options: ProcessManagerOptions): ProcessManager {
    return new this(options)
  }

  /**
   * Create a ProcessManager.
   *
   * @param options - The supervisor options.
   */
  constructor (private readonly options: ProcessManagerOptions) {}

  /**
   * Whether a child is currently running.
   */
  get running (): boolean {
    return this.child !== undefined && this.child.exitCode === null && !this.child.killed
  }

  /**
   * Start the child process (first launch). No-op once stopped.
   */
  start (): void {
    if (this.stopped) { return }
    this.bindSignals()
    this.child = spawn(this.options.command, this.options.args, { stdio: 'inherit', cwd: this.options.cwd })
    this.child.on('exit', (code, signal) => {
      if (!this.restarting && !this.stopped) { this.options.onExit?.(code, signal ?? null) }
    })
  }

  /**
   * Restart the child: terminate the current one, wait for it to actually exit (so the port is
   * released), then spawn a fresh one. No-op once stopped.
   */
  async restart (): Promise<void> {
    if (this.stopped) { return }
    await this.terminateChild()
    this.start()
  }

  /**
   * Stop the supervisor permanently and terminate the child.
   */
  async stop (): Promise<void> {
    this.stopped = true
    await this.terminateChild()
  }

  /**
   * Terminate the current child and resolve once it has exited (or been force-killed).
   */
  private async terminateChild (): Promise<void> {
    const child = this.child
    this.child = undefined

    if (child === undefined) { return }

    this.restarting = true
    await stopChild(child, this.options.killTimeout)
    this.restarting = false
  }

  /**
   * Take over the process's stop, once, so the child is always cleaned up on shutdown.
   *
   * The process-wide handlers belong to {@link ownShutdown}: a handler of our own that exits would
   * race the entry point's, which ends the process at once and leaves the child running.
   */
  private bindSignals (): void {
    if (this.signalsBound) { return }
    this.signalsBound = true

    ownShutdown(async () => await this.stop())
  }
}

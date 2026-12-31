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
 * timeout), and only then spawns the replacement.
 *
 * It owns the shutdown too (see {@link ownShutdown}), so that nothing the session started outlives
 * it: on `SIGINT`, `SIGTERM` or `SIGHUP` it stops the child, waits until it is gone, and only then
 * lets the process exit with `0`; and whatever way the process leaves (`process.exit`, a crash), a
 * child still running is killed on the way out. It only ever signals the processes it spawned.
 */
export class ProcessManager {
  private child?: ChildProcess
  private termination?: Promise<void>
  private readonly alive = new Set<ChildProcess>()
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
    const child = spawn(this.options.command, this.options.args, { stdio: 'inherit', cwd: this.options.cwd })

    this.child = child
    this.alive.add(child)
    child.on('exit', (code, signal) => {
      this.alive.delete(child)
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
   *
   * A termination already under way is THE termination: a signal that arrives while a restart is
   * waiting for the old child waits for that child too, instead of finding nothing to stop and
   * letting the process exit while the old one still holds the port.
   */
  private async terminateChild (): Promise<void> {
    if (this.termination !== undefined) { return await this.termination }

    const child = this.child
    this.child = undefined

    if (child === undefined) { return }

    this.restarting = true
    this.termination = stopChild(child, this.options.killTimeout).finally(() => {
      this.restarting = false
      this.termination = undefined
    })

    return await this.termination
  }

  /**
   * Take over the process's stop, once, so the child is always cleaned up when the session ends.
   *
   * The signal handlers belong to {@link ownShutdown}: a handler of our own that exits would race
   * the entry point's, which ends the process at once and leaves the child running. What is left to
   * this manager is the net under it: the `exit` handler is what keeps every other way out (a crash,
   * a `process.exit`) from orphaning the child.
   */
  private bindSignals (): void {
    if (this.signalsBound) { return }
    this.signalsBound = true

    ownShutdown(async () => await this.stop())
    process.once('exit', () => this.killRemaining())
  }

  /**
   * Kill whatever this manager started that is still running.
   *
   * Synchronous, because it runs inside an `exit` handler, where nothing asynchronous completes.
   * That rules out a graceful stop and a wait: this is the net under `stop()`, not a replacement.
   *
   * It never raises. A handler of `exit` that throws replaces the way the process was leaving by an
   * uncaught exception, and one child that cannot be killed must not spare the others.
   */
  private killRemaining (): void {
    this.alive.forEach((child) => {
      try {
        child.kill('SIGKILL')
      } catch {
        // Nothing left to do for this one: the process is already on its way out.
      }
    })
  }
}

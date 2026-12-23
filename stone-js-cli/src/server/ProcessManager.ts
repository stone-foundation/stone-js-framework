import spawn from 'cross-spawn'
import { ChildProcess } from 'node:child_process'

/**
 * Options for a {@link ProcessManager}.
 */
export interface ProcessManagerOptions {
  /** The command to run (e.g. `'node'`). */
  command: string
  /** The command arguments. */
  args: string[]
  /** Milliseconds to wait for a graceful exit before force-killing. Default 5000. */
  killTimeout?: number
  /** Called when the supervised child exits on its own (not during a managed restart/stop). */
  onExit?: (code: number | null) => void
}

/**
 * The signals that end a dev session: Ctrl+C, a process manager's stop, a closed terminal.
 */
const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/**
 * Marks the signal handler that tears the child down, so the entry point (`bin/stone.mjs`) knows
 * that someone is already doing it and must not exit underneath it.
 *
 * A registry symbol, not an export: the entry point is a plain script that runs before any command
 * exists, and a shared name is all the two have to agree on. `bin/stone.mjs` reads the same key.
 */
const SHUTDOWN_OWNER = Symbol.for('@stone-js/cli.shutdownOwner')

/**
 * How long to wait for a process to report its death after `SIGKILL`, which it cannot refuse.
 */
const KILL_REPORT_TIMEOUT = 1000

/**
 * Supervises a single long-running child process for the dev server.
 *
 * A naive `kill(); spawn()` restart races on the listening port (the old process has not yet
 * released it → intermittent `EADDRINUSE`). This manager makes restarts deterministic: it
 * sends `SIGTERM`, **waits for the child's `exit` event** (force-killing with `SIGKILL` after a
 * timeout), and only then spawns the replacement.
 *
 * It owns the shutdown too, so that nothing the session started outlives it: on `SIGINT`,
 * `SIGTERM` or `SIGHUP` it stops the child, waits until it is gone, and only then lets the process
 * exit; and whatever way the process leaves (a second signal, `process.exit`, a crash), a child
 * still running is killed on the way out. It only ever signals the processes it spawned.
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
    const child = spawn(this.options.command, this.options.args, { stdio: 'inherit' })

    this.child = child
    this.alive.add(child)
    child.on('exit', (code) => {
      this.alive.delete(child)
      if (!this.restarting && !this.stopped) { this.options.onExit?.(code) }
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

    if (child === undefined || child.exitCode !== null || child.killed) { return }

    this.restarting = true
    this.termination = new Promise<void>((resolve) => {
      let reported: NodeJS.Timeout | undefined
      const timer = setTimeout(() => {
        reported = setTimeout(resolve, KILL_REPORT_TIMEOUT)
        child.kill('SIGKILL')
      }, this.options.killTimeout ?? 5000)

      child.once('exit', () => {
        clearTimeout(timer)
        clearTimeout(reported)
        resolve()
      })

      child.kill('SIGTERM')
    }).finally(() => {
      this.restarting = false
      this.termination = undefined
    })

    return await this.termination
  }

  /**
   * Bind the shutdown once, so the child is always cleaned up when the session ends.
   *
   * The signal handlers run `stop()` and exit once it has resolved, which is what makes the child
   * gone, and the port free, before the parent is. They are `once`: a second signal is an impatient
   * user, and is left to the entry point, which exits at once. The `exit` handler is what keeps that
   * (and every other way out) from orphaning the child.
   */
  private bindSignals (): void {
    if (this.signalsBound) { return }
    this.signalsBound = true

    const shutdown = (): void => {
      void this.stop().finally(() => process.exit(0))
    }

    Object.assign(shutdown, { [SHUTDOWN_OWNER]: true })

    SHUTDOWN_SIGNALS.forEach((signal) => process.once(signal, shutdown))
    process.once('exit', () => this.killRemaining())
  }

  /**
   * Kill whatever this manager started that is still running.
   *
   * Synchronous, because it runs inside an `exit` handler, where nothing asynchronous completes.
   * That rules out a graceful stop and a wait: this is the net under `stop()`, not a replacement.
   */
  private killRemaining (): void {
    this.alive.forEach((child) => child.kill('SIGKILL'))
  }
}

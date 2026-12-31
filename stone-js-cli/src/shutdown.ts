import { constants } from 'node:os'
import { ChildProcess } from 'node:child_process'

/**
 * How the CLI ends when a signal asks it to.
 *
 * A signal does not mean the same thing to every command, and the command is the one that knows:
 *
 * - A build that is interrupted did not finish, so it is not a success. The process leaves with
 *   `128 + the signal number` (130 for `SIGINT`, 143 for `SIGTERM`, 129 for `SIGHUP`), which is what a shell reports for
 *   a process that a signal killed, so a script that waits on it sees an interruption, not a build.
 * - A server that is stopped is doing what it was asked to do. `stone dev` and `stone preview` stop
 *   what they launched, wait until it is gone, and leave with `0`: they are what a developer ends with
 *   Ctrl+C, and a status other than `0` there is noise that `npm run dev` turns into an error report.
 *
 * The entry point installs the first behaviour for everything ({@link listenForShutdown}), and a
 * command that owns its stop replaces it with its own ({@link ownShutdown}). Nobody else touches the
 * process-wide signal handlers, so there is exactly one place where the process decides how to end.
 */

/** The signals that ask a process to stop: Ctrl+C, what a supervisor or `kill` sends, a closed terminal. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/** How long to wait for a process to report its death after `SIGKILL`, which it cannot refuse. */
const KILL_REPORT_TIMEOUT = 1000

type ShutdownSignal = typeof SIGNALS[number]

/** What a command does to stop what it started. Resolves once everything it started is gone. */
type Stop = () => Promise<void> | void

let owner: Stop | undefined
let stopping = false

/**
 * The status of a process that a signal ended: 128 plus the signal number.
 *
 * @param signal - The signal.
 * @returns The exit status.
 */
const exitCodeOf = (signal: ShutdownSignal): number => 128 + constants.signals[signal]

/**
 * Answer a signal the way the running command decided.
 *
 * @param signal - The signal received.
 */
function onSignal (signal: ShutdownSignal): void {
  // A second Ctrl+C while the first is honoured does not hurry anything: the stop is already bounded
  // (a child that ignores `SIGTERM` is killed after a timeout), and leaving now would leave it behind.
  if (stopping) { return }

  const stop = owner

  if (stop === undefined) {
    process.exit(exitCodeOf(signal))
    return
  }

  stopping = true

  // Always leave, and leave with a status that says whether stopping worked: `0`, or `1` when it threw.
  void (async () => await stop())()
    .then(() => 0, () => 1)
    .then((code) => process.exit(code))
}

const handlers = Object.fromEntries(SIGNALS.map((signal) => [signal, () => onSignal(signal)])) as Record<ShutdownSignal, () => void>

/**
 * Make the process answer `SIGINT`, `SIGTERM` and `SIGHUP`, once, however many times this is called.
 *
 * Until a command takes over with {@link ownShutdown}, a signal ends the process with
 * `128 + the signal number`. Called by the entry point first thing, so that a build interrupted at any
 * moment ends that way, and by {@link ownShutdown} so that a command never depends on it.
 */
export function listenForShutdown (): void {
  for (const signal of SIGNALS) {
    if (!process.listeners(signal).includes(handlers[signal])) {
      process.on(signal, handlers[signal])
    }
  }
}

/**
 * Declare that the running command owns its stop.
 *
 * For a command whose process outlives its own `handle()` because it keeps something running until a
 * person ends it: a development server, a preview, a watch. On `SIGINT`, `SIGTERM` or `SIGHUP` the process
 * calls `stop`, waits for it to resolve, and leaves with `0`. It is a normal end, because stopping is
 * what the command was waiting for.
 *
 * Only the command knows what it started, so only the command can stop it. This is what keeps a
 * server it launched from outliving the CLI as an orphan.
 *
 * @param stop - Stops what the command started and resolves once it is gone.
 */
export function ownShutdown (stop: Stop): void {
  owner = stop
  listenForShutdown()
}

/**
 * Stop a child process, and be certain it stopped.
 *
 * `SIGTERM` is a request, not a guarantee: a server is free to shut down gracefully, and a graceful
 * shutdown that waits on something that never comes never finishes. So this waits for the exit, and
 * forces it with `SIGKILL` when it does not come within `killTimeout`, then waits for the exit that
 * `SIGKILL` guarantees (a port is free once the process is gone, not once it was asked to go), but
 * not for ever: a process that never reports its death does not hold the CLI.
 *
 * @param child - The child to stop.
 * @param killTimeout - Milliseconds to wait for a graceful exit before forcing it.
 * @returns Resolves once the child has exited, or been killed.
 */
export async function stopChild (child: ChildProcess, killTimeout = 5000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) { return }

  await new Promise<void>((resolve) => {
    let reported: NodeJS.Timeout | undefined
    const timer = setTimeout(() => {
      reported = setTimeout(resolve, KILL_REPORT_TIMEOUT)
      child.kill('SIGKILL')
    }, killTimeout)

    child.once('exit', () => {
      clearTimeout(timer)
      clearTimeout(reported)
      resolve()
    })

    child.kill('SIGTERM')
  })
}

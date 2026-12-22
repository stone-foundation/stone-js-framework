import { CliError } from './errors/CliError'
import { ConsoleContext } from './declarations'
import { CancellationError } from './errors/CancellationError'
import { IErrorHandler, IncomingEvent, OutgoingResponse } from '@stone-js/core'

/**
 * Class representing an ConsoleErrorHandler.
 *
 * Kernel level error handler for CLI applications. It is registered as the `default` handler, so
 * it answers for every command and for every kind of error, not only for a {@link CliError}.
 */
export class ConsoleErrorHandler implements IErrorHandler<IncomingEvent> {
  /**
   * Create an ConsoleErrorHandler.
   *
   * @param context - The service container to manage dependencies.
  */
  constructor (private readonly context: ConsoleContext) {}

  /**
   * Handle an error.
   *
   * @param error - The error to handle.
   * @returns The outgoing http response.
   */
  public handle (error: Error): OutgoingResponse {
    // Choosing not to proceed is a complete interaction, so it gets a neutral line and a clean
    // exit: `info` prints no `✖`, and a zero status stops npm from stacking a crash report and a
    // debug-log path on top of a decision the user made on purpose. Handled here rather than in
    // the command so it covers every prompt-driven command, and so no command needs the catch-all
    // that once made real failures exit `0`.
    if (error instanceof CancellationError) {
      this.context.commandOutput.info(error.message)
      return OutgoingResponse.create({ statusCode: 0 })
    }

    this.context.commandOutput.error(this.describe(error))

    // Then leave, deliberately. Setting an exit code only ends the process if the event loop drains,
    // and after a React build it does not: the build loads its own views bundle in this process (to
    // read the routes out of it), that bundle embeds `react-dom/server.browser`, and that module
    // opens a `MessageChannel` it never closes. Measured, that port is the only thing still active
    // once a failed build has printed its error; Vite, esbuild and Rollup leave nothing behind. A
    // successful React build leaves on purpose for the same reason, and a failed one has more
    // reason to: it used to print the right message, resolve the right code, and then hang, which
    // in CI is worse than the failure it was reporting. Unref'd, so a command that can end on its
    // own still does.
    setImmediate(() => process.exit(1)).unref()

    return OutgoingResponse.create({ statusCode: 1 })
  }

  /**
   * What to tell the person at the terminal.
   *
   * A {@link CliError} is a sentence written for them, so it is printed as it is. Anything else is a
   * defect in a command or in a tool the command drove (a bundler, a compiler), and its stack is the
   * only way to find where. It already opens with the message, so nothing is printed twice.
   *
   * @param error - The error to describe.
   * @returns The text to print.
   */
  private describe (error: Error): string {
    return error instanceof CliError ? error.message : String(error?.stack ?? error?.message ?? error)
  }
}

import { Argv } from 'yargs'
import { constants } from 'node:os'
import { IncomingEvent } from '@stone-js/core'
import { buildPath } from '@stone-js/filesystem'
import { ConsoleContext } from '../declarations'
import { StoneReporter } from '../StoneReporter'
import { CliError } from '../errors/CliError'
import { ownShutdown } from '../shutdown'
import { ProcessManager } from '../server/ProcessManager'
import { CommandOptions } from '@stone-js/node-cli-adapter'
import { StoneBuilderDefinition } from '../builders/declarations'
import { resolveBuilder, resolveBuilderDefinition, runBuilderStep } from '../builders/resolveBuilder'

/**
 * The serve command options.
 */
export const serveCommandOptions: CommandOptions = {
  name: 'serve',
  alias: 'dev',
  args: ['[target]'],
  desc: 'Run project in dev mode',
  options: (yargs: Argv) => {
    return yargs
      .positional('target', {
        type: 'string',
        desc: 'app target to serve'
      })
      .option('language', {
        alias: 'lang',
        type: 'string',
        desc: 'language to use',
        choices: ['javascript', 'typescript']
      })
      .option('rendering', {
        alias: 'r',
        type: 'string',
        desc: 'web rendering type',
        choices: ['csr', 'ssr']
      })
      .option('imperative', {
        alias: 'i',
        type: 'boolean',
        desc: 'imperative api'
      })
  }
}

/**
 * The signals that ask a server to stop: Ctrl+C, and what a supervisor or `kill` sends. A server that
 * ends from one of them was stopped, which is what a dev server is for. Any other signal (`SIGKILL`
 * from the out-of-memory killer or a `kill -9`, `SIGABRT`, `SIGSEGV`, ...) is something ending it.
 */
const STOP_SIGNALS: ReadonlySet<NodeJS.Signals> = new Set<NodeJS.Signals>(['SIGINT', 'SIGTERM'])

/**
 * The serve command class.
 *
 * Owns the dev-server lifecycle: it builds once, launches a supervised child process, and — for
 * backend apps — watches the sources to rebuild and restart on change. Console output is
 * context-aware: the first launch shows a banner + build spinner + "watching" hint, while a
 * live-reload cycle shows a concise "changed → rebuilt · restarted" line.
 */
export class ServeCommand {
  private readonly reporter: StoneReporter
  private processManager?: ProcessManager

  /**
   * Create a new instance of ServeCommand.
   *
   * @param context - The service container to manage dependencies.
   */
  constructor (private readonly context: ConsoleContext) {
    this.reporter = StoneReporter.create(
      context.commandOutput,
      context.blueprint.get<string>('stone.builder.version', '') ?? ''
    )
  }

  /**
   * Handle the incoming event.
   *
   * @param event - The incoming event.
   */
  async handle (event: IncomingEvent): Promise<void> {
    // A dev server is a server from the moment the command starts, so a Ctrl+C during the first build
    // ends it the way a Ctrl+C later does: what was launched, if anything, is stopped, and the status is
    // `0`. Once the child is launched, its manager takes over the same stop for the rest of the run.
    ownShutdown(async () => await this.processManager?.stop())

    // Which target answers, and how it wants to be supervised, are the target's business.
    // This command only knows the two ways a dev server can be run.
    const definition = resolveBuilderDefinition(this.context, event)

    if (definition.devMode === 'self-hosted') {
      await this.startSelfHostedServer(event, definition)
    } else {
      await this.startServerAndWatchFiles(event, definition)
    }
  }

  /**
   * Start a dev server that reloads itself (Vite's HMR, Expo's dev server), so no process
   * restart is wired here: the child hot-reloads on its own, and we only launch and follow it.
   *
   * @param event - The incoming event.
   */
  private async startSelfHostedServer (event: IncomingEvent, definition: StoneBuilderDefinition): Promise<void> {
    this.reporter.step('Starting dev server…')

    await runBuilderStep(this.context, event, 'dev')

    const entry = definition.devEntry?.(this.context.blueprint)

    if (entry === undefined) {
      // The target delegates to another tool, whose own process is the dev server. There is
      // nothing to launch and nothing to supervise, so the step above owns the terminal.
      return
    }

    // The dev server owns reloading; if it exits on its own there is nothing left to do, so
    // mirror how it ended.
    this.launch(entry, process.argv.slice(2), (code, signal) => process.exit(this.statusOfExit(code, signal)))
    this.reporter.hint('HMR enabled — press Ctrl+C to stop')
  }

  /**
   * Start the backend dev server and watch the sources: rebuild (Rollup) then restart the
   * supervised child on every change.
   *
   * @param event - The incoming event.
   */
  private async startServerAndWatchFiles (event: IncomingEvent, definition: StoneBuilderDefinition): Promise<void> {
    const builder = resolveBuilder(this.context, event)
    const entry = definition.devEntry?.(this.context.blueprint) ?? buildPath('server.mjs')

    this.reporter.step('Starting dev server…')
    const spinner = this.reporter.spin('Building application…')
    const startedAt = Date.now()

    try {
      await builder.dev?.(event)
      const elapsed = `(${Date.now() - startedAt}ms)`
      spinner.succeed(this.context.commandOutput.format.greenBright(
        `Built ${this.context.commandOutput.format.gray(elapsed)}`
      ))
    } catch (error: any) {
      spinner.fail(this.context.commandOutput.format.redBright('Build failed'))
      // A dev server that never started is a failure: the command ends with a failing status and
      // leaves nothing running, instead of returning as if it had been stopped. The reason is
      // reported once, by the error handler.
      throw new CliError(String(error?.message ?? error), { cause: error })
    }

    // First launch prints the URLs (server.dev set printUrls=true); then we watch for changes.
    // If the server crashes on its own, keep the watcher alive so the next edit restarts it.
    this.launch(entry, process.argv.slice(2), (code, signal) => {
      if (signal !== null && !STOP_SIGNALS.has(signal)) {
        this.reporter.warn(`Server was killed by ${signal}. Waiting for changes to restart…`)
      } else if (code !== null && code !== 0) {
        this.reporter.warn(`Server exited (code ${code}). Waiting for changes to restart…`)
      }
    })
    this.reporter.hint('Watching for changes — press Ctrl+C to stop')

    builder.watchFiles?.(async (path, count) => {
      this.reporter.changed(path, count)
      const rebuiltAt = Date.now()
      try {
        await builder.dev?.(event, true) // restart cycle: printUrls=false (URLs already shown)
        await this.processManager?.restart()
        this.reporter.success('Rebuilt · server restarted', Date.now() - rebuiltAt)
      } catch (error: any) {
        this.reporter.error(`Rebuild failed: ${String(error?.message ?? error)}`)
      }
    })
  }

  /**
   * The status the CLI ends with when a self-hosted dev server ends on its own.
   *
   * What the server returned is what the CLI returns. A server that a signal ended has no status, and
   * the signal says who ended it: `SIGINT` and `SIGTERM` are the developer's stop (`0`, as when the
   * CLI itself is asked to stop), anything else is the server being killed (the out-of-memory killer,
   * `kill -9`, a crash), which is said and ends with `128 + the signal number`, what a shell reports.
   *
   * @param code - The exit code of the server, or `null` when a signal ended it.
   * @param signal - The signal that ended the server, or `null`.
   * @returns The exit status of the CLI.
   */
  private statusOfExit (code: number | null, signal: NodeJS.Signals | null): number {
    if (signal === null || STOP_SIGNALS.has(signal)) { return code ?? 0 }

    this.reporter.error(`The dev server was killed by ${signal}.`)

    return 128 + (constants.signals[signal] ?? 0)
  }

  /**
   * Launch the supervised child process.
   *
   * @param entry - The entry file to run with Node.
   * @param args - Extra process arguments to forward.
   * @param onExit - Called when the child exits on its own (not during a managed restart/stop).
   */
  private launch (entry: string, args: string[], onExit: (code: number | null, signal: NodeJS.Signals | null) => void): void {
    this.processManager = ProcessManager.create({
      command: 'node',
      args: [entry, ...args],
      onExit
    })
    this.processManager.start()
  }
}

import { Argv } from 'yargs'
import spawn from 'cross-spawn'
import process from 'node:process'
import { CliError } from '../errors/CliError'
import { createRequire } from 'node:module'
import { IncomingEvent } from '@stone-js/core'
import { basePath } from '@stone-js/filesystem'
import { ConsoleContext } from '../declarations'
import { ChildProcess } from 'node:child_process'
import { CommandOptions } from '@stone-js/node-cli-adapter'
import { ownShutdown, stopChild } from '../shutdown'
import { isTypescriptApp, setupProcessSignalHandlers } from '../utils'

/**
 * The typings command options.
 */
export const typingsCommandOptions: CommandOptions = {
  name: 'typings',
  alias: 'ty',
  desc: 'Check code typings for typescript',
  options: (yargs: Argv) => {
    return yargs
      .option('watch', {
        alias: 'w',
        type: 'boolean',
        default: false,
        desc: 'Launch checker in watch mode for Typescript'
      })
  }
}

/**
 * The typings command class.
 */
export class TypingsCommand {
  private stopping = false
  private serverProcess?: ChildProcess

  /**
   * Create a new instance of TypingsCommand.
   *
   * @param context - The service container to manage dependencies.
   */
  constructor (private readonly context: ConsoleContext) {
    setupProcessSignalHandlers(() => this.serverProcess)
  }

  /**
   * Handle the incoming event.
   */
  async handle (event: IncomingEvent): Promise<void> {
    if (isTypescriptApp(this.context.blueprint, event)) {
      const watch = event.get<boolean>('watch', false)

      // A watch ends when the developer stops it, so a signal is its normal end: stop the checker,
      // wait until it is gone, leave with `0`. A one-off check interrupted by a signal did not finish,
      // and ends with `128 + the signal number`.
      if (watch) { ownShutdown(async () => await this.stopChecker()) }

      this.startProcess(watch ? ['--watch'] : [])
    }
  }

  /**
   * Stop the checker, if it was started, and wait until it is gone.
   */
  private async stopChecker (): Promise<void> {
    // The checker's status is not this command's: it answers a request to stop with whatever it likes
    // (a watch commonly ends with the signal's own status), and a stop that was asked for ends with 0.
    this.stopping = true
    if (this.serverProcess !== undefined) { await stopChild(this.serverProcess) }
  }

  /**
   * Start Process.
   */
  private startProcess (args: string[] = []): void {
    this.serverProcess = spawn('node', [this.resolveChecker(), '--noEmit'].concat(args), { stdio: 'inherit' })
    this.serverProcess.on('exit', (code) => { if (!this.stopping) { process.exit(code ?? 0) } })
  }

  /**
   * The script of the TypeScript checker, which `node` runs.
   *
   * It is the package's own `bin/tsc`, found the way Node finds any package: first from the project, so
   * the application is checked by the version it declares, then from this CLI, which depends on
   * TypeScript itself, so a project that does not list it (the starters do not) is still checked.
   * `node_modules/.bin/tsc` is not that script: it is a symlink under npm, and a `sh` shim under pnpm
   * that Node cannot run.
   *
   * @returns The absolute path of the checker's script.
   * @throws CliError when no TypeScript can be found.
   */
  private resolveChecker (): string {
    const script = 'typescript/bin/tsc'

    for (const from of [basePath('package.json'), import.meta.url]) {
      try {
        return createRequire(from).resolve(script)
      } catch {}
    }

    throw new CliError('The TypeScript compiler was not found: install it with `npm install --save-dev typescript`.')
  }
}

import { Argv } from 'yargs'
import fsExtra from 'fs-extra'
import { parse } from 'node:path'
import { ConsoleContext } from '../declarations'
import { IncomingEvent, isNotEmpty } from '@stone-js/core'
import { CommandOptions } from '@stone-js/node-cli-adapter'
import { basePath } from '@stone-js/filesystem'
import { CliError } from '../errors/CliError'
import { ProcessManager } from '../server/ProcessManager'
import { resolveBuilderDefinition, runBuilderStep } from '../builders/resolveBuilder'

const { pathExistsSync } = fsExtra

/**
 * The preview command options.
 */
export const previewCommandOptions: CommandOptions = {
  name: 'preview',
  alias: 'p',
  args: ['[filename]'],
  desc: 'Run project in preview mode',
  options: (yargs: Argv) => {
    return yargs
      .positional('filename', {
        type: 'string',
        desc: 'file path to preview'
      })
      .option('target', {
        alias: 't',
        type: 'string',
        desc: 'app target to preview',
        choices: ['server', 'react']
      })
  }
}

/**
 * The preview command class.
 *
 * A preview is a server that runs until a person stops it, so it owns its stop: on `SIGINT` or
 * `SIGTERM` its {@link ProcessManager} stops the server, waits until it is gone, and the command
 * ends with `0`. Launched any other way, the server would outlive the CLI.
 */
export class PreviewCommand {
  /**
   * Create a new instance of PreviewCommand.
   *
   * @param context - The service container to manage dependencies.
   */
  constructor (private readonly context: ConsoleContext) {}

  /**
   * Handle the incoming event.
   *
   * @param event - The incoming event.
   */
  async handle (event: IncomingEvent): Promise<void> {
    const filename = event.get<string>('filename')

    if (isNotEmpty<string>(filename) && pathExistsSync(basePath(filename))) {
      const parsed = parse(basePath(filename))
      this.startProcess(parsed.base, parsed.dir)
    } else {
      const definition = resolveBuilderDefinition(this.context, event)

      await runBuilderStep(this.context, event, 'preview')

      const entry = definition.previewEntry?.(this.context.blueprint)

      if (entry === undefined) {
        throw new CliError(`The "${definition.target}" target cannot be previewed: it declares no preview entry.`)
      }

      this.startProcess(entry)
    }
  }

  /**
   * Start Process.
   */
  private startProcess (path: string, cwd?: string): void {
    ProcessManager.create({
      cwd,
      command: 'node',
      args: [path],
      onExit: (code) => process.exit(code ?? 0)
    }).start()
  }
}

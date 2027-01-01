import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { McpDevError } from '../errors/McpDevError'
import { runCheck } from '../check/run'
import type { IncomingEvent } from '@stone-js/core'
import type { CheckSnapshot } from '../check/declarations'
import type { McpDevCommandOptions, IArgv } from '../declarations'
import type { ConsoleContext } from '@stone-js/cli'
import { CHECK_ENTRY_FILE, CHECK_OUTCOME_FILE, checkEntrySource, spawnBoot } from '../check/spawnBoot'

/**
 * Configuration for the `check` command.
 */
export const checkCommandOptions: McpDevCommandOptions = {
  name: 'check',
  desc: 'Check the application and the project without starting any adapter, and say what to fix (exit 0 passed, 1 errors, 2 could not run)',
  options: (yargs: IArgv) => {
    return yargs
      .option('json', { type: 'boolean', desc: 'Print one JSON document on stdout and nothing else (the shape is check.schema.json)' })
      .option('strict', { type: 'boolean', desc: 'Fail on warnings too' })
  }
}

/** The output methods that write to stdout, which belongs to the report under `--json`. */
const STDOUT_METHODS = ['log', 'info', 'debug', 'table'] as const

/**
 * Send everything the build and the application print through `console` to stderr, and give it back.
 *
 * Under `--json` stdout carries one document and nothing else, and the build (banners, progress,
 * the plugins it announces) is not in our hands.
 *
 * @returns The function that restores `console`.
 */
function routeStdoutToStderr (): () => void {
  const originals = STDOUT_METHODS.map((method) => console[method])

  for (const method of STDOUT_METHODS) { console[method] = (...args: unknown[]): void => { console.error(...args) } }

  return () => { STDOUT_METHODS.forEach((method, index) => { console[method] = originals[index] as never }) }
}

/**
 * `stone check`: validate the application's blueprint and the project, starting nothing.
 *
 * It builds the application the way `stone <command>` does, then assembles its blueprint in a process of
 * its own with the adapter replaced by one that does nothing. The rules read what that left behind, and
 * the project's files, and every finding says where it is and what to do about it.
 */
export class CheckCommand {
  /**
   * @param context - The CLI's console context: the event, the blueprint and the output.
   * @throws {McpDevError} If the context is not provided.
   */
  constructor (private readonly context: ConsoleContext) {
    if (context === undefined) {
      throw new McpDevError('The console context is required to create a CheckCommand instance.')
    }
  }

  /**
   * Handle the `check` command: print the report, then leave with the exit code it asks for.
   *
   * @param event - The incoming CLI event carrying the parsed flags.
   */
  async handle (event: IncomingEvent): Promise<void> {
    const json = event.getMetadataValue<boolean>('json', false)
    const cwd = process.cwd()
    const restore = json ? routeStdoutToStderr() : undefined

    try {
      const { output, code } = await runCheck({
        cwd,
        json,
        strict: event.getMetadataValue<boolean>('strict', false),
        boot: async () => await this.boot(event, cwd)
      })

      restore?.()
      // Leave deliberately, once stdout is flushed: a build tool leaves handles behind, and the exit code is the answer.
      process.stdout.write(output, () => process.exit(code))
    } finally {
      restore?.()
    }
  }

  /**
   * Build the application for the console, write the entry and run it.
   *
   * @param event - The incoming event, carrying the CLI flags.
   * @param cwd - The project root.
   * @returns What assembling the application left behind.
   */
  private async boot (event: IncomingEvent, cwd: string): Promise<CheckSnapshot> {
    // Loaded here and not at the top: this package is also what an application imports to publish its
    // configuration, and an application has no business loading the CLI.
    const { runBuilderStep, applyPluginInjections } = await import('@stone-js/cli')
    const directory = join(cwd, '.stone')

    try {
      // The build that every custom command runs, so the modules and the plugins are the real ones.
      await runBuilderStep(this.context, event, 'console')
    } catch (error) {
      // A bundler names its virtual modules with a NUL character, which has no place in text a person or a program reads.
      const reason = (error instanceof Error ? error.message : String(error)).replaceAll('\u0000', '')

      throw new McpDevError(
        `The application could not be built: ${reason}`,
        { code: 'STONE_CHECK_COULD_NOT_RUN', metadata: { fix: 'Fix the build error in the message (`stone build` shows it on its own), then run `stone check` again.' } }
      )
    }

    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, CHECK_ENTRY_FILE), applyPluginInjections(checkEntrySource(), this.context.blueprint, directory), 'utf-8')

    return await spawnBoot(join(directory, CHECK_ENTRY_FILE), join(directory, CHECK_OUTCOME_FILE), cwd)
  }
}

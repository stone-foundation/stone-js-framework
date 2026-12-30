import { cliVersion } from './utils'
import { IBlueprint, IncomingEvent } from '@stone-js/core'
import { StoneReporter } from './StoneReporter'
import { CommandOutput, MetaCommandHandler } from '@stone-js/node-cli-adapter'

/**
 * Print the Stone.js signature banner once, before any command runs.
 *
 * The banner (the « Le Portail » logo + wordmark) is the CLI's signature: every command shows it,
 * exactly once. Registered on the `onExecutingEventHandler` lifecycle hook, which fires once per
 * command invocation; the container is injected, so `commandOutput` and `blueprint` are resolved
 * from it (same bindings the commands use).
 *
 * A command run with `--json` writes data to stdout for a program to read, and a banner in front of
 * it is not JSON: it is skipped, and nothing else is printed to stdout on its behalf. So is the banner
 * of a command that declares `banner: false` (a server that speaks a protocol on stdout).
 *
 * @param context - The injected container, destructured to its command output, blueprint and event.
 */
export function PrintBannerHook (
  { commandOutput, blueprint, event }: { commandOutput: CommandOutput, blueprint: IBlueprint, event?: IncomingEvent }
): void {
  if (event?.getMetadataValue<boolean>('json', false) === true) { return }
  if (declaresNoBanner(blueprint, event?.get<string>('_task'))) { return }

  // The app's own version when it declares one (a built project), else the CLI's version. Nothing
  // sets `stone.builder.version` during `stone init`: there is no project to read a version from
  // yet, and the framework's version is the meaningful one there anyway (lockstep releases).
  const version = blueprint.get<string>('stone.builder.version', '') ?? ''
  StoneReporter.create(commandOutput, version.length > 0 ? version : cliVersion()).banner()
}

/**
 * Tell whether the command being run declared that it prints no banner.
 *
 * @param blueprint - The blueprint holding the registered commands.
 * @param task - The name or alias the command was invoked with.
 * @returns `true` when the command declares `banner: false`.
 */
function declaresNoBanner (blueprint: IBlueprint, task?: string): boolean {
  if (task === undefined || task === '') { return false }

  const commands = blueprint.get<MetaCommandHandler[]>('stone.adapter.commands', [])

  return Array.isArray(commands) &&
    commands.some(({ options }) => options.banner === false && [options.name, ...[options.alias ?? []].flat()].includes(task))
}

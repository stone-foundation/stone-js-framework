import { CommandBuilder } from 'yargs'
import { COMMAND_KEY } from './constants'
import { ClassType, setClassMetadata } from '@stone-js/core'

/**
 * Command options.
 *
 * Represents the configuration options for a CLI command.
 */
export interface CommandOptions {

  /**
   * The unique name of the command.
   */
  name: string

  /**
   * Alias or aliases for the command, used for identification or access.
   * Can be a single alias or an array of aliases.
   */
  alias?: string | string[]

  /**
   * The arguments required or accepted by the command.
   * Can be a single argument or an array of arguments.
   */
  args?: string | string[]

  /**
   * The description of the command.
   */
  desc?: string

  /**
   * Whether the command's standard output belongs to a protocol rather than to a person.
   *
   * A command that serves a protocol over stdio (an MCP or language server, a JSON-RPC peer) or whose
   * output another program reads must be the only writer on stdout: one stray line before or between
   * its messages is a parse error for the program on the other end. Declaring it here lets whatever
   * prints around commands (the Stone CLI's banner is one) keep out of the way, without knowing which
   * command it is. Anything such a command wants a person to read belongs on stderr.
   *
   * Defaults to `false`.
   */
  reservesStdout?: boolean

  /**
   * A map of additional options for the command, where the key is the option name
   * and the value is its description.
   */
  options?: Partial<CommandBuilder<{}>>

  /**
   * Whether the CLI prints its signature banner before this command runs. It does by default.
   * A command that owns stdout, because it speaks a protocol or prints data a program reads,
   * sets it to `false`: a logo in front of its output is not part of that output.
   */
  banner?: boolean
}

/**
 * Command decorator to mark a class as a command and automatically bind it to the container.
 *
 * This decorator is useful for marking classes that should be treated as commands by the Stone.js framework,
 * making them easily injectable and manageable by the command container.
 *
 * @param options - The configuration options for the command, including singleton and alias settings.
 * @returns A decorator function to set metadata on the target class.
 *
 * @example
 * ```typescript
 * @Command({ alias: 'MyCommand' })
 * class MyCommand {
 *   // Command class logic here.
 * }
 * ```
 */
export const Command = <T extends ClassType = ClassType>(options: Partial<CommandOptions> = {}): ClassDecorator => {
  return setClassMetadata<T>(COMMAND_KEY, { options, isClass: true })
}

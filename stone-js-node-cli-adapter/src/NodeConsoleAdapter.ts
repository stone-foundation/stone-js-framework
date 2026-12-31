import {
  RawResponse,
  NodeConsoleEvent,
  MetaCommandHandler,
  NodeConsoleAdapterContext,
  NodeConsoleExecutionContext
} from './declarations'
import {
  Adapter,
  IBlueprint,
  IncomingEvent,
  OutgoingResponse,
  RawResponseOptions,
  AdapterEventBuilder,
  IncomingEventOptions
} from '@stone-js/core'
import process, { argv } from 'node:process'
import { dirname, join } from 'node:path'
import { readFileSync, realpathSync } from 'node:fs'
import { hideBin, Parser } from 'yargs/helpers'
import yargs, { BuilderCallback } from 'yargs'
import { CommandOptions } from './decorators/Command'
import { RawResponseWrapper } from './RawResponseWrapper'
import { NodeConsoleAdapterError } from './errors/NodeConsoleAdapterError'
import { COMMAND_NOT_FOUND_CODE, EXIT_COMMAND_NOT_FOUND, EXIT_FAILURE, EXIT_SUCCESS } from './constants'

/**
 * What `--version` shows when the app gives no `stone.adapter.version` and no `package.json`
 * with a version is found above the script that started the process.
 */
const UNKNOWN_VERSION = 'unknown'

/**
 * The version of the package that runs: the `version` of the nearest `package.json` above the
 * entry script (symlinks such as `node_modules/.bin/<name>` are followed to the real file).
 *
 * @returns The version, or `unknown` when it cannot be read.
 */
function resolveEntryVersion (): string {
  try {
    let directory = dirname(realpathSync(argv[1] ?? ''))

    while (true) {
      try {
        const { version } = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')) as { version?: unknown }
        if (typeof version === 'string' && version !== '') { return version }
      } catch { /* No readable package.json here: keep going up. */ }

      const parent = dirname(directory)
      if (parent === directory) { return UNKNOWN_VERSION }
      directory = parent
    }
  } catch {
    return UNKNOWN_VERSION
  }
}

/**
 * Node Console Adapter for Stone.js.
 *
 * The `NodeConsoleAdapter` provides seamless integration between Stone.js applications
 * and the Node Console environment. It processes incoming events from Node Console,
 * transforms them into `IncomingEvent` instances, and returns a `RawResponse`.
 *
 * This adapter ensures compatibility with Node Console's execution model and
 * abstracts the event handling process for Stone.js developers.
 *
 * @template NodeConsoleEvent - The type of the raw event received from Node Console.
 * @template RawResponse - The type of the response to send back to Node Console.
 * @template NodeConsoleExecutionContext - The Node Console execution context type.
 * @template IncomingEvent - The type of the processed incoming event.
 * @template IncomingEventOptions - Options used to create an incoming event.
 * @template OutgoingResponse - The type of the outgoing response after processing.
 * @template NodeConsoleAdapterContext - Context type specific to the adapter.
 *
 * @extends Adapter
 *
 * @example
 * ```typescript
 * import { NodeConsoleAdapter } from '@stone-js/node-cli-adapter';
 *
 * const adapter = NodeConsoleAdapter.create({...});
 *
 * const handler = await adapter.run();
 *
 * export { handler };
 * ```
 *
 * @see {@link https://stone-js.com/docs Stone.js Documentation}
 */
export class NodeConsoleAdapter extends Adapter<
NodeConsoleEvent,
RawResponse,
NodeConsoleExecutionContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
NodeConsoleAdapterContext
> {
  /**
   * Creates an instance of the `NodeConsoleAdapter`.
   *
   * @param blueprint - The application blueprint.
   * @returns A new instance of `NodeConsoleAdapter`.
   *
   * @example
   * ```typescript
   * const adapter = NodeConsoleAdapter.create(blueprint);
   * await adapter.run();
   * ```
   */
  static create (blueprint: IBlueprint): NodeConsoleAdapter {
    return new this(blueprint)
  }

  /**
   * Retrieves the list of registered command classes.
   *
   * @returns An array of command constructor functions.
   */
  private get commands (): Array<MetaCommandHandler<IncomingEvent, OutgoingResponse>> {
    return this.blueprint.get<Array<MetaCommandHandler<IncomingEvent, OutgoingResponse>>>('stone.adapter.commands', [])
  }

  /**
   * Executes the adapter and provides a Node Console-compatible handler function.
   *
   * The `run` method processes events, manages context, and returns the appropriate response.
   *
   * @template ExecutionResultType - The type representing the Node Console event handler function.
   * @returns A promise resolving to the Node Console handler function.
   * @throws {NodeConsoleAdapterError} If used outside the Node Console environment.
   */
  public async run<ExecutionResultType = RawResponse>(): Promise<ExecutionResultType> {
    await this.onStart()

    const version = this.blueprint.get<string>('stone.adapter.version', resolveEntryVersion())
    const scriptName = this.blueprint.get<string>('stone.adapter.scriptName', 'stone')
    const args = hideBin(argv)
    const executionContext = yargs(args).help(!this.isDelegatedToWildcard(args)).version(version).scriptName(scriptName)
    const rawEvent = await this.registerAppCommands(executionContext).makeRawEvent(executionContext)
    const response = await this.eventListener(rawEvent, executionContext)

    await this.executeHooks('onStop')

    response === COMMAND_NOT_FOUND_CODE && executionContext.showHelp()

    // Close the Integration loop: a CLI's native effect is the process exit code. We apply a
    // POSIX-normalized code to `process.exitCode` (rather than `process.exit`) so pending I/O
    // still flushes and the shell/CI sees real success or failure instead of a silent 0.
    this.applyExitCode(response)

    return response as ExecutionResultType
  }

  /**
   * Whether the task typed is one this program does not know, and so is handed to its wildcard command.
   *
   * A wildcard command stands for another program (the CLI hands the commands of the application to
   * the application's own console). What follows the task is that program's to read, `--help` included:
   * read here, it would print the help of this program, which has nothing to say about the command.
   *
   * @param args - The command line, without the node binary and the script.
   * @returns True when the task is unknown here and a wildcard command is registered.
   */
  private isDelegatedToWildcard (args: string[]): boolean {
    const [task] = Parser(args)._
    const names = this.commands.flatMap(({ options }) => [options.name, ...[options.alias ?? []].flat()])

    return task !== undefined && names.includes('*') && !names.includes(String(task))
  }

  /**
   * Apply the resolved response as the process exit code (POSIX-normalized).
   *
   * @param response - The raw response (an HTTP-ish status/exit code).
   */
  protected applyExitCode (response: RawResponse): void {
    process.exitCode = this.toPosixExitCode(response)
  }

  /**
   * Normalize an internal response code to a POSIX exit code (0-255).
   *
   * Success (0 or a 2xx status) → 0; a "command not found" marker → 127; anything else that is
   * not a finite in-range code → 1 (general failure). Codes already in the 0-255 range pass
   * through so a command can return a precise POSIX code.
   *
   * @param code - The raw response code.
   * @returns The POSIX exit code.
   */
  protected toPosixExitCode (code: RawResponse): number {
    const value = Number(code)
    if (!Number.isFinite(value)) { return EXIT_FAILURE }
    if (value === 0 || (value >= 200 && value < 300)) { return EXIT_SUCCESS }
    if (value === COMMAND_NOT_FOUND_CODE) { return EXIT_COMMAND_NOT_FOUND }
    if (Number.isInteger(value) && value > 0 && value <= 255) { return value }
    return EXIT_FAILURE
  }

  /**
   * Initializes the adapter and validates its execution context.
   *
   * Ensures the adapter is running in a Node Console environment. If not, it
   * throws an error to prevent misuse.
   *
   * @throws {NodeConsoleAdapterError} If executed outside a Node Console context (e.g., browser).
   */
  protected async onStart (): Promise<void> {
    if (typeof window === 'object') {
      throw new NodeConsoleAdapterError(
        'This `NodeConsoleAdapter` must be used only in Node Console context.'
      )
    }

    await this.executeHooks('onStart')
  }

  /**
   * Processes an incoming Node Console event.
   *
   * This method transforms the raw Node Console event into a Stone.js `IncomingEvent`,
   * processes it through the pipeline, and generates a `RawResponse` to send back.
   *
   * @param rawEvent - The raw Node Console event to be processed.
   * @param executionContext - The Node Console execution context for the event.
   * @returns A promise resolving to the processed `RawResponse`.
   */
  protected async eventListener (rawEvent: NodeConsoleEvent, executionContext: NodeConsoleExecutionContext): Promise<RawResponse> {
    const incomingEventBuilder = AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
      resolver: (options) => IncomingEvent.create(options)
    })

    const rawResponseBuilder = AdapterEventBuilder.create<RawResponseOptions, RawResponseWrapper>({
      resolver: (options) => RawResponseWrapper.create(options)
    })

    const rawResponse: RawResponse = 0

    const context: NodeConsoleAdapterContext = {
      rawEvent,
      rawResponse,
      executionContext,
      rawResponseBuilder,
      incomingEventBuilder
    }

    try {
      const eventHandler = this.resolveEventHandler()
      await this.executeEventHandlerHooks('onInit', eventHandler)
      return await this.sendEventThroughDestination(context, eventHandler)
    } catch (error: any) {
      const rawResponseBuilder = await this.handleError(error, context)
      return await this.buildRawResponse({ ...context, rawResponseBuilder })
    }
  }

  /**
   * Creates a raw event object from the parsed command line arguments.
   *
   * @param builder - The execution context that provides the parsed command line arguments.
   * @returns A promise that resolves to a `NodeConsoleEvent` object containing the parsed arguments.
   *
   * The returned object includes all parsed arguments except for `_` and `$0`, which are stored
   * separately in the `_extra` and `_script` properties, respectively.
   */
  private async makeRawEvent (builder: NodeConsoleExecutionContext): Promise<NodeConsoleEvent> {
    const argv = await builder.parse()
    const args = Object.fromEntries(Object.entries(argv).filter(([key]) => !['_', '$0'].includes(key)))
    return {
      ...args,
      _extra: argv._,
      _script: argv.$0
    }
  }

  /**
   * Registers application commands in the service container.
   */
  private registerAppCommands (builder: NodeConsoleExecutionContext): this {
    this
      .commands
      .forEach(({ options }) => this.registerCommand(options, builder))

    return this
  }

  /**
   * Registers a single command using its `registerCommand` method.
   *
   * @param command - The command instance to register.
   */
  private registerCommand (options: CommandOptions, builder: NodeConsoleExecutionContext): void {
    const cmd: string[] = [[options.name].concat(options.args ?? []).join(' ')].concat(options.alias ?? [])
    builder.command(cmd, options.desc ?? '', options.options as BuilderCallback<{}, {}>)
  }
}

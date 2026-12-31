import { initMcpJson } from '../mcpJson'
import { McpDevError } from '../errors/McpDevError'
import { readInitRequest } from '../assistants/options'
import { initForAssistants } from '../assistants/install'
import { createCheckTool } from '../check/tool'
import { createIntrospectionTools } from '../introspection'
import { resolveTools, startMcpDevServer } from '../McpDevServer'
import { IBlueprint, IContainer, IncomingEvent } from '@stone-js/core'
import { McpDevCommandOptions, IArgv, McpDevOptions, McpToolDef } from '../declarations'

/**
 * The tools the server registers besides its built-in ones: what the application publishes, the check,
 * and the project's own.
 *
 * `--init` lists the tools in the context file it writes and the server registers them when it runs, so
 * both ask for this list. Two copies of it would drift: a tool added to one and not the other is a
 * tool the assistant is told about and cannot call, or can call and was never told about.
 *
 * @param blueprint - The application's blueprint.
 * @param options - The project's `stone.builder.mcpDev` options.
 * @returns The tools to register.
 */
const serverTools = (blueprint: IBlueprint, options: McpDevOptions): McpToolDef[] => [
  ...createIntrospectionTools(blueprint),
  createCheckTool(),
  ...(options.tools ?? [])
]

/**
 * Configuration for the `mcp` command.
 */
export const mcpCommandOptions: McpDevCommandOptions = {
  name: 'mcp',
  alias: 'm',
  desc: 'Start an MCP server (stdio) exposing Stone.js knowledge + your app + your tools to a coding agent',
  // The stdio transport speaks JSON-RPC on stdout, so nothing else may be written there, not even the
  // CLI's banner. The command says so, and the CLI keeps out of the way.
  reservesStdout: true,
  options: (yargs: IArgv) => {
    return yargs
      .option('init', { type: 'boolean', desc: 'Register this server in .mcp.json (create/merge) and exit. With an assistant flag, install for that assistant instead' })
      .option('claude', { type: 'boolean', desc: 'With --init: .mcp.json, .claude/skills/ and CLAUDE.md for Claude Code' })
      .option('cursor', { type: 'boolean', desc: 'With --init: .cursor/mcp.json, .cursor/skills/ and .cursor/rules/stone-js.mdc for Cursor' })
      .option('codex', { type: 'boolean', desc: 'With --init: .codex/config.toml, .agents/skills/ and AGENTS.md for Codex' })
      .option('copilot', { type: 'boolean', desc: 'With --init: .mcp.json, .github/skills/ and .github/copilot-instructions.md for GitHub Copilot in VS Code' })
      .option('gemini', { type: 'boolean', desc: 'With --init: .gemini/settings.json, .gemini/skills/ and GEMINI.md for Gemini CLI' })
      .option('antigravity', { type: 'boolean', desc: 'With --init: .agents/mcp_config.json, .agents/skills/ and AGENTS.md for Antigravity CLI' })
      .option('agents', { type: 'boolean', desc: 'With --init: .mcp.json, .agents/skills/ and AGENTS.md, the convention several assistants read' })
      .option('all', { type: 'boolean', desc: 'With --init: install for every assistant above' })
      .option('dry-run', { type: 'boolean', desc: 'With --init and an assistant: print what would be done and write nothing' })
      .option('force', { type: 'boolean', desc: 'With --init and an assistant: take over a skill folder that was not installed by this command' })
      .option('name', { type: 'string', desc: 'Override the MCP server name' })
      .option('quiet', { type: 'boolean', desc: 'Silence the stderr activity log' })
  }
}

/**
 * Starts the MCP dev server from the `stone mcp` command.
 *
 * It reads `stone.mcpDev` from the blueprint (server name, instructions, your tools) and lets the
 * MCP SDK own the protocol and tool execution: framework knowledge helpers do not need to traverse
 * the kernel. `--name` / `--quiet` flags override the configured values.
 */
export class McpCommand {
  /**
   * @param container - The dependency injection container.
   * @throws {McpDevError} If the container is not provided.
   */
  constructor (private readonly container: IContainer) {
    if (container === undefined) {
      throw new McpDevError('Container is required to create a McpCommand instance.')
    }
  }

  /**
   * Handle the `mcp` command: start the server and keep it running until interrupted.
   *
   * @param event - The incoming CLI event carrying the parsed flags.
   */
  async handle (event: IncomingEvent): Promise<void> {
    const blueprint = this.container.make<IBlueprint>('blueprint')

    const options = blueprint.get<McpDevOptions>('stone.builder.mcpDev', {})
    // Read first, so an option that only means something with --init is an error here too, not ignored.
    const request = readInitRequest(event)

    if (event.getMetadataValue<boolean>('init', false)) {
      if (request === undefined) {
        const { file, changed } = initMcpJson(process.cwd())
        process.stderr.write(changed ? `mcp: registered this server in ${file}\n` : `mcp: ${file} already registers this server\n`)
        return
      }

      // The tools the context file lists are the ones this server registers, taken from its own registry.
      const tools = resolveTools({ ...options, tools: serverTools(blueprint, options) })
        .map(({ name, description }) => ({ name, description: description ?? '' }))
      const result = initForAssistants({ root: process.cwd(), ...request, tools })
      process.stderr.write(result.text)
      if (result.refused) { throw new McpDevError('stone mcp --init was refused: see above. Nothing was written.') }
      return
    }

    const name = event.getMetadataValue<string | undefined>('name', options.name)
    const quiet = event.getMetadataValue<boolean>('quiet', options.quiet ?? false)
    const tools = serverTools(blueprint, options)

    await startMcpDevServer({ ...options, name, quiet, tools })
  }
}

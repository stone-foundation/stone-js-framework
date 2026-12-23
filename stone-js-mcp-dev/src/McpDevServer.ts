import { z } from 'zod'
import { hasMcpJson } from './mcpJson'
import { McpDevError } from './errors/McpDevError'
import { stoneMcpTools, createReportTools } from './tools'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { McpDevLogger, McpDevOptions, McpToolDef } from './declarations'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { DEFAULT_MCP_INSTRUCTIONS, DEFAULT_MCP_SERVER_NAME, DEFAULT_MCP_SERVER_VERSION } from './constants'

/**
 * An MCP tool result payload (the SDK content shape).
 */
export interface McpToolResult {
  content: Array<{ type: 'text', text: string }>
  isError?: boolean
}

/**
 * Wrap any handler return value as MCP text content (JSON for structured data).
 *
 * @param result - The value a tool handler returned.
 * @returns The MCP content payload.
 */
export function toToolContent (result: unknown): McpToolResult {
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2)
  return { content: [{ type: 'text', text }] }
}

/**
 * Create the activity logger. It writes to **stderr** (never stdout, which the stdio transport
 * reserves for the JSON-RPC protocol); a no-op when `quiet` is set.
 *
 * @param quiet - Silence the log.
 * @returns The logger.
 */
export function createStderrLogger (quiet: boolean = false): McpDevLogger {
  return (message: string): void => {
    if (!quiet) { process.stderr.write(`${message}\n`) }
  }
}

/**
 * Resolve the full tool list: the built-in framework-knowledge tools, the optional GitHub report
 * tools, then the app's own tools.
 *
 * @param options - The dev-server options.
 * @returns The merged tool list.
 */
export function resolveTools (options: McpDevOptions): McpToolDef[] {
  return [
    ...stoneMcpTools,
    ...(options.report !== undefined ? createReportTools(options.report) : []),
    ...(options.tools ?? [])
  ]
}

/**
 * Build the SDK callback for one tool: log the call to stderr, run the handler, log the outcome,
 * and wrap the result (or the error) as MCP content.
 *
 * @param tool - The tool definition.
 * @param log - The activity logger.
 * @returns The SDK tool callback.
 */
export function createToolCallback (
  tool: McpToolDef,
  log: McpDevLogger
): (args: Record<string, unknown>) => Promise<McpToolResult> {
  return async (args: Record<string, unknown>): Promise<McpToolResult> => {
    const input = args ?? {}
    log(`→ ${tool.name}(${JSON.stringify(input)})`)
    try {
      const result = await tool.handler(input)
      log(`← ${tool.name} ok`)
      return toToolContent(result)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      log(`← ${tool.name} error: ${message}`)
      return { ...toToolContent({ error: message }), isError: true }
    }
  }
}

/** Whether a value is a Zod schema (any version) rather than data. */
const isZodSchema = (value: unknown): boolean => typeof value === 'object' && value !== null && ('_zod' in value || '_def' in value)

/**
 * Whether a declared `inputSchema` is a JSON Schema.
 *
 * A Zod raw shape is an object whose values are Zod schemas, so its `type` key (if it has one) holds a
 * schema, never a string; a JSON Schema's `type` names a type, and its `properties` hold plain
 * descriptions. That is what tells them apart without guessing.
 *
 * @param schema - The declared schema.
 * @returns `true` for a JSON Schema.
 */
function isJsonSchema (schema: unknown): schema is Record<string, unknown> {
  if (typeof schema !== 'object' || schema === null || isZodSchema(schema)) { return false }

  const { type, properties } = schema as { type?: unknown, properties?: unknown }
  const describesProperties = typeof properties === 'object' && properties !== null && !Object.values(properties).some(isZodSchema)

  return typeof type === 'string' || Array.isArray(type) || describesProperties
}

/**
 * The schema the SDK takes for a tool.
 *
 * The SDK describes a tool's arguments with Zod, but a tool declared in `stone.config.mjs` is plain
 * data and has no reason to import a schema library, so a JSON Schema is accepted as well and read into
 * the Zod schema the SDK announces and validates with. Anything else is passed through as it is.
 *
 * @param tool - The tool definition.
 * @returns The schema for the SDK, or `undefined` for a tool that takes no arguments.
 * @throws {McpDevError} If a JSON Schema cannot be read.
 */
function toolSchema (tool: McpToolDef): McpToolDef['inputSchema'] {
  if (!isJsonSchema(tool.inputSchema)) { return tool.inputSchema }

  // Arguments are always an object: a schema that lists `properties` and says no more means that.
  const schema: unknown = { type: 'object', ...tool.inputSchema }

  try {
    return z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]) as unknown as McpToolDef['inputSchema']
  } catch (error: unknown) {
    throw new McpDevError(`Tool "${tool.name}": its inputSchema is a JSON Schema this server cannot read (${(error as Error).message}).`)
  }
}

/**
 * Build a fully-configured MCP server: advertise the instructions and register every resolved tool
 * with its logging callback. The handlers run in-process (dev/knowledge helpers, not the domain).
 *
 * A tool that cannot be registered stops the server with an error that names it, rather than with the
 * SDK's, which does not: the client only ever sees the connection close.
 *
 * @param options - The dev-server options.
 * @param log - The activity logger.
 * @returns The configured MCP server.
 * @throws {McpDevError} If a tool's `inputSchema` is neither a Zod schema nor a JSON Schema.
 */
export function buildMcpServer (options: McpDevOptions, log: McpDevLogger): McpServer {
  const server = new McpServer(
    { name: options.name ?? DEFAULT_MCP_SERVER_NAME, version: options.version ?? DEFAULT_MCP_SERVER_VERSION },
    { instructions: options.instructions ?? DEFAULT_MCP_INSTRUCTIONS }
  )

  for (const tool of resolveTools(options)) {
    const inputSchema = toolSchema(tool)

    try {
      // A tool with no schema is registered with none at all, rather than with an empty one: both are
      // advertised as taking no arguments, but the empty shape reads like a declared contract when it
      // is the absence of one.
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: inputSchema as never },
        createToolCallback(tool, log) as never
      )
    } catch (error: unknown) {
      throw new McpDevError(`Tool "${tool.name}" was not registered: its inputSchema must be a Zod schema or a JSON Schema object (${(error as Error).message}).`)
    }
  }

  return server
}

/**
 * Start the MCP dev server over stdio and keep it alive until the process is interrupted.
 *
 * The stdio transport speaks JSON-RPC on stdout and keeps the event loop alive by reading stdin,
 * so `Ctrl+C` (SIGINT) stops it, exactly like `stone dev`.
 *
 * @param options - The dev-server options.
 */
/* v8 ignore start -- process lifecycle: stdio transport + signal handling, not unit-testable */
export async function startMcpDevServer (options: McpDevOptions): Promise<void> {
  const log = createStderrLogger(options.quiet)
  const server = buildMcpServer(options, log)
  const transport = new StdioServerTransport()

  const shutdown = (): void => {
    log('mcp: shutting down')
    void server.close().finally(() => process.exit(0))
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)

  if (!hasMcpJson(process.cwd())) {
    log('mcp: no .mcp.json found — run `stone mcp --init` to register this server for your agent')
  }

  await server.connect(transport)
  log(`mcp: ${resolveTools(options).length} tools ready on stdio — press Ctrl+C to stop`)
}
/* v8 ignore stop */

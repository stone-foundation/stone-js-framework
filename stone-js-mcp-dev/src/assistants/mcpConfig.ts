import { Sandbox } from './sandbox'
import { AssistantId, Plan, ReportEntry } from './declarations'
import { upsertBlock } from './managedBlock'
import { mcpServerEntry, mergeMcpJson } from '../mcpJson'

/** How an assistant's project file declares MCP servers. */
export type McpFormat =
  | { kind: 'json', path: string, entry?: (base: { command: string, args: string[] }) => Record<string, unknown> }
  | { kind: 'toml', path: string }

/** A line of a TOML file that begins or ends a managed block. */
const MARKER = /^# stone-js:(begin|end)\b/m

/** The table a developer writes to declare the server themselves. */
const OWN_TABLE = /^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*(?:stone|"stone"|'stone')[ \t]*\]/m

/**
 * Shapes of declaring the server that a block appended at the end of the file would collide with.
 * Any one of them is enough, and each is a line of its own, so they are read one at a time.
 */
const COLLIDES = [
  // `[mcp_servers]`: the table that holds every server.
  /^[ \t]*\[[ \t]*mcp_servers[ \t]*\]/m,
  // `[mcp_servers.stone.env]`: a table inside the server's own.
  /^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*(?:stone|"stone"|'stone')[ \t]*\./m,
  // `mcp_servers = { ... }`: every server written inline.
  /^[ \t]*mcp_servers[ \t]*=/m,
  // `mcp_servers.stone.command = ...`: the server written with dotted keys. A bare name has to end
  // there (`stonex` is another server), and a quoted one ends with its quote.
  /^[ \t]*mcp_servers[ \t]*\.[ \t]*(?:stone\b|"stone"|'stone')/m
]

/** The block that declares the server in a TOML file. */
function tomlLines (): string[] {
  const { command, args } = mcpServerEntry()
  return ['[mcp_servers.stone]', `command = ${JSON.stringify(command)}`, `args = [${args.map((arg) => JSON.stringify(arg)).join(', ')}]`]
}

/** The indentation a JSON file uses, so a merge does not reformat it. */
function indentOf (text: string): string | number {
  return /^([ \t]+)"/m.exec(text)?.[1] ?? 2
}

/** The entry to add by hand, as lines a person can paste. */
function snippet (format: McpFormat): string[] {
  if (format.kind === 'toml') { return tomlLines() }
  return [`"stone": ${JSON.stringify(format.entry?.(mcpServerEntry()) ?? mcpServerEntry())}`]
}

/** What {@link planMcp} reads and decides on the way, shared by the steps it is made of. */
interface McpPlanning {
  format: McpFormat
  existing: string | undefined
  entry: ReportEntry
  plan: Plan
}

/** Leave the file alone and show the entry to add by hand, with the reason. */
function byHand ({ format, entry, plan }: McpPlanning, reason: string, outcome: 'refused' | 'skipped'): Plan {
  entry.outcome = outcome
  entry.notes.push(reason, 'add this to it yourself:', ...snippet(format).map((line) => `  ${line}`))
  return plan
}

/** Write the file: created when there was none, updated when there was. */
function write ({ format, existing, entry, plan }: McpPlanning, text: string): Plan {
  entry.outcome = existing === undefined ? 'created' : 'updated'
  plan.writes.push({ path: format.path, content: text })
  return plan
}

/** Whether a value is a JSON object: not a list, not `null`. */
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The object a JSON file holds when it is one whose `mcpServers`, if it has any, is one too. */
function parseMcpConfig (text: string): Record<string, unknown> | undefined {
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return undefined }

  if (!isRecord(parsed)) { return undefined }

  const servers = parsed.mcpServers
  return servers === undefined || isRecord(servers) ? parsed : undefined
}

/** A TOML file: the entry is a managed block, and a file that declares the server in its own way is left alone. */
function planToml (planning: McpPlanning, version: string): Plan {
  const { existing, plan } = planning
  const ours = existing !== undefined && MARKER.test(existing)

  if (!ours && existing !== undefined) {
    if (OWN_TABLE.test(existing)) { return plan }
    if (COLLIDES.some((shape) => shape.test(existing))) {
      return byHand(planning, 'it declares mcp_servers in a shape that is not merged automatically, so it was not touched', 'skipped')
    }
  }

  const upsert = upsertBlock(existing, tomlLines(), 'hash', version)
  if ('damaged' in upsert) { return byHand(planning, `the managed block in it is damaged (stone-js:begin / stone-js:end): ${upsert.damaged}`, 'refused') }
  return upsert.text === existing ? plan : write(planning, upsert.text)
}

/** A JSON file: the `stone` entry is merged in, keeping the file's indentation and line endings. */
function planJson (planning: McpPlanning, format: Extract<McpFormat, { kind: 'json' }>): Plan {
  const { existing, plan } = planning

  const config = existing === undefined ? undefined : parseMcpConfig(existing)
  if (existing !== undefined && config === undefined) {
    return byHand(planning, `${format.path} is not a JSON object with an "mcpServers" object, so it was not touched`, 'refused')
  }

  const merged = mergeMcpJson(config)
  if (!merged.changed) { return plan }

  const servers = merged.config.mcpServers as Record<string, unknown>
  servers.stone = format.entry?.(mcpServerEntry()) ?? servers.stone

  const eol = existing?.includes('\r\n') === true ? '\r\n' : '\n'
  const json = JSON.stringify(merged.config, null, existing === undefined ? 2 : indentOf(existing)).replaceAll('\n', eol)
  return write(planning, existing !== undefined && !existing.endsWith('\n') ? json : `${json}${eol}`)
}

/**
 * Decide what registering the `stone` server in an assistant's project file does.
 *
 * JSON files are merged through the same logic `.mcp.json` always used: the `stone` entry is added
 * when it is absent, and everything else, including a `stone` entry the developer customised, is
 * kept. A file that is not an object, or whose `mcpServers` is not one, is refused rather than
 * overwritten. A TOML file is not parsed: the entry is a managed block, and a file that already
 * declares `stone` in a shape the block would collide with is left alone and the entry is shown.
 *
 * @param sandbox - The project folder.
 * @param format - The assistant's file and format.
 * @param version - The version stamped on a managed block.
 * @param targets - The assistants that asked.
 * @returns The plan.
 */
export function planMcp (sandbox: Sandbox, format: McpFormat, version: string, targets: AssistantId[]): Plan {
  const entry: ReportEntry = { kind: 'mcp', path: format.path, outcome: 'unchanged', targets, notes: [] }
  const planning: McpPlanning = { format, existing: sandbox.readText(format.path), entry, plan: { entry, writes: [], removes: [] } }

  return format.kind === 'toml' ? planToml(planning, version) : planJson(planning, format)
}

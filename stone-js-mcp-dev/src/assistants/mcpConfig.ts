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

/** Shapes of declaring the server that a block appended at the end of the file would collide with. */
const COLLIDES = /^[ \t]*(?:\[[ \t]*mcp_servers[ \t]*\]|\[[ \t]*mcp_servers[ \t]*\.[ \t]*(?:stone|"stone"|'stone')[ \t]*\.|mcp_servers[ \t]*=|mcp_servers[ \t]*\.[ \t]*(?:stone|"stone"|'stone')\b)/m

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
  const plan: Plan = { entry, writes: [], removes: [] }
  const existing = sandbox.readText(format.path)

  const byHand = (reason: string, outcome: 'refused' | 'skipped'): Plan => {
    entry.outcome = outcome
    entry.notes.push(reason, 'add this to it yourself:', ...snippet(format).map((line) => `  ${line}`))
    return plan
  }

  const write = (text: string): Plan => {
    entry.outcome = existing === undefined ? 'created' : 'updated'
    plan.writes.push({ path: format.path, content: text })
    return plan
  }

  if (format.kind === 'toml') {
    const ours = existing !== undefined && MARKER.test(existing)
    if (!ours && existing !== undefined && OWN_TABLE.test(existing)) { return plan }
    if (!ours && existing !== undefined && COLLIDES.test(existing)) {
      return byHand('it declares mcp_servers in a shape that is not merged automatically, so it was not touched', 'skipped')
    }
    const upsert = upsertBlock(existing, tomlLines(), 'hash', version)
    if ('damaged' in upsert) { return byHand(`the managed block in it is damaged (stone-js:begin / stone-js:end): ${upsert.damaged}`, 'refused') }
    return upsert.text === existing ? plan : write(upsert.text)
  }

  let config: Record<string, unknown> | undefined
  if (existing !== undefined) {
    try {
      const parsed: unknown = JSON.parse(existing)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) { throw new Error('not an object') }
      const servers = (parsed as { mcpServers?: unknown }).mcpServers
      if (servers !== undefined && (typeof servers !== 'object' || servers === null || Array.isArray(servers))) { throw new Error('mcpServers is not an object') }
      config = parsed as Record<string, unknown>
    } catch {
      return byHand(`${format.path} is not a JSON object with an "mcpServers" object, so it was not touched`, 'refused')
    }
  }

  const merged = mergeMcpJson(config)
  if (!merged.changed) { return plan }

  const servers = merged.config.mcpServers as Record<string, unknown>
  servers.stone = format.entry?.(mcpServerEntry()) ?? servers.stone

  const eol = existing?.includes('\r\n') === true ? '\r\n' : '\n'
  const json = JSON.stringify(merged.config, null, existing === undefined ? 2 : indentOf(existing)).replaceAll('\n', eol)
  return write(existing !== undefined && !existing.endsWith('\n') ? json : `${json}${eol}`)
}

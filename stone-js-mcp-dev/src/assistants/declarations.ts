/**
 * The assistants `stone mcp --init` can install for, one flag each (`--claude`, `--cursor`, ...).
 *
 * Only an assistant whose own documentation says where a project keeps its skills, its context file
 * and its MCP configuration is listed here. `agents` is the neutral target: the `AGENTS.md`
 * convention and the `.agents/skills/` folder that several assistants read.
 */
export type AssistantId = 'claude' | 'cursor' | 'codex' | 'copilot' | 'gemini' | 'antigravity' | 'agents'

/** What happened, or would happen, to one file or folder. */
export type Outcome = 'created' | 'updated' | 'unchanged' | 'skipped' | 'refused'

/** What a report line is about. */
export type EntryKind = 'mcp' | 'context' | 'skill'

/** One tool of the server's own registry, as far as an assistant's context file needs it. */
export interface ToolSummary {
  name: string
  description: string
}

/** One line of the report: a file or a folder, what became of it, and why when it matters. */
export interface ReportEntry {
  kind: EntryKind
  /** Relative to the project root, with `/` separators (or `skills/<name>` for a problem in the package's own skills). */
  path: string
  outcome: Outcome
  /** The assistants that asked for it (a file two of them share is reported once). */
  targets: AssistantId[]
  /** Explanations, printed under the line. */
  notes: string[]
}

/** What `initForAssistants` did, or in a dry run would do. */
export interface AssistantInitResult {
  entries: ReportEntry[]
  /** True when something could not be done safely: nothing was written. */
  refused: boolean
  /** The human summary. */
  text: string
}

/** A file to write, relative to the project root. */
export interface PlannedWrite {
  path: string
  content: string | Buffer
}

/** What planning one unit of work (a file, a skill folder) decided. */
export interface Plan {
  entry: ReportEntry
  writes: PlannedWrite[]
  /** Files to remove: only ever files this command installed and nobody edited. */
  removes: string[]
}

/** The facts about the project the context file states. */
export interface ProjectFacts {
  name: string
  language: 'TypeScript' | 'JavaScript'
  esm: boolean
  stoneConfig?: string
  scripts: Array<{ name: string, command: string }>
  modules: Array<{ name: string, version: string, installed: boolean, tier: string }>
}

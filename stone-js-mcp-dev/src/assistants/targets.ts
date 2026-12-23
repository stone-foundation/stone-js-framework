import { McpFormat } from './mcpConfig'
import { AssistantId } from './declarations'

/** Where one assistant keeps what `--init` installs for it. */
export interface Target {
  id: AssistantId
  /** The skills folder, relative to the project. Each skill is a folder inside it, with a `SKILL.md`. */
  skillsDir: string
  /** The context file: its path, and what a new file starts with before the managed block. */
  context: { path: string, header?: string }
  /** The project file that declares MCP servers. */
  mcp: McpFormat
  /** Something to tell the developer after the install, when the assistant has a catch. */
  note?: string
}

/** A server entry with the transport named, which Cursor's documentation shows for a stdio server. */
const stdio = (base: { command: string, args: string[] }): Record<string, unknown> => ({ type: 'stdio', ...base })

/**
 * The assistants, and where each documents that a project keeps its files.
 *
 * Each row was read from the assistant's own documentation (see the README for the pages): a path
 * here is a claim about someone else's product, so a target is added only when its documentation
 * says where. Assistants that read a convention rather than a product folder share it: `AGENTS.md`
 * and `.agents/skills/` are read by several, which is what the `agents` target is for.
 */
export const TARGETS: Record<AssistantId, Target> = {
  // Claude Code: `.claude/skills/<name>/SKILL.md`, a `CLAUDE.md` at the project root, and `.mcp.json`
  // for project-scoped MCP servers (root key `mcpServers`).
  claude: {
    id: 'claude',
    skillsDir: '.claude/skills',
    context: { path: 'CLAUDE.md' },
    mcp: { kind: 'json', path: '.mcp.json' }
  },
  // Cursor: `.cursor/rules/*.mdc` rules with front matter, `.cursor/skills/` for Agent Skills, and
  // `.cursor/mcp.json` with `mcpServers` and the transport named.
  cursor: {
    id: 'cursor',
    skillsDir: '.cursor/skills',
    context: { path: '.cursor/rules/stone-js.mdc', header: '---\ndescription: Stone.js conventions, tools and skills for this project\nalwaysApply: true\n---\n\n' },
    mcp: { kind: 'json', path: '.cursor/mcp.json', entry: stdio }
  },
  // Codex: `AGENTS.md`, skills in `.agents/skills/`, and MCP servers in `.codex/config.toml`
  // (`[mcp_servers.<name>]`), which it reads for trusted projects only.
  codex: {
    id: 'codex',
    skillsDir: '.agents/skills',
    context: { path: 'AGENTS.md' },
    mcp: { kind: 'toml', path: '.codex/config.toml' },
    note: 'Codex reads .codex/config.toml only for a trusted project. To register the server for yourself instead, run: codex mcp add stone -- npx stone mcp'
  },
  // GitHub Copilot in VS Code: `.github/copilot-instructions.md`, skills in `.github/skills/`, and
  // the portable workspace-root `.mcp.json` its documentation recommends for new configurations
  // (the editor-managed `.vscode/mcp.json` is documented as deprecated).
  copilot: {
    id: 'copilot',
    skillsDir: '.github/skills',
    context: { path: '.github/copilot-instructions.md' },
    mcp: { kind: 'json', path: '.mcp.json' }
  },
  // Gemini CLI: `GEMINI.md`, `.gemini/skills/`, and `.gemini/settings.json` with `mcpServers`.
  gemini: {
    id: 'gemini',
    skillsDir: '.gemini/skills',
    context: { path: 'GEMINI.md' },
    mcp: { kind: 'json', path: '.gemini/settings.json' }
  },
  // Antigravity CLI, which succeeds Gemini CLI: it reads `AGENTS.md`, skills in `.agents/skills/`,
  // and the workspace MCP file `.agents/mcp_config.json` (root key `mcpServers`).
  antigravity: {
    id: 'antigravity',
    skillsDir: '.agents/skills',
    context: { path: 'AGENTS.md' },
    mcp: { kind: 'json', path: '.agents/mcp_config.json' }
  },
  // The neutral target: the `AGENTS.md` convention and `.agents/skills/`, plus the portable
  // `.mcp.json`. No product, so no catch.
  agents: {
    id: 'agents',
    skillsDir: '.agents/skills',
    context: { path: 'AGENTS.md' },
    mcp: { kind: 'json', path: '.mcp.json' }
  }
}

/** Every assistant, in the order the report lists them. */
export const ASSISTANT_IDS: AssistantId[] = Object.keys(TARGETS) as AssistantId[]

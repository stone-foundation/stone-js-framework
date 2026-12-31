import { join } from 'node:path'
import { IncomingEvent } from '@stone-js/core'
import { McpDevError } from '../../src/errors/McpDevError'
import { McpCommand, mcpCommandOptions } from '../../src/commands/McpCommand'
import { cleanup, makeProject, PACKAGE_VERSION, realTools, tree, writeFiles } from './support'
import { existsSync, readFileSync } from 'node:fs'

/** The command, built the way the CLI builds it, with a blueprint that answers from a plain object. */
const makeCommand = (config: Record<string, unknown> = {}): McpCommand => {
  const store: Record<string, unknown> = { 'stone.builder.mcpDev': config }
  const blueprint = { get: (key: string, fallback?: unknown) => (key in store ? store[key] : fallback) }
  const container = { make: () => blueprint }
  return new McpCommand(container as never)
}

/**
 * A real event, carrying the flags the way the CLI adapter hands them over: what yargs parsed (a
 * `--dry-run` arrives under both `dry-run` and `dryRun`) plus the three keys the adapter adds itself,
 * `_task` (the command), `_script` and `_extra` (the positional arguments left over).
 */
const eventFor = (flags: Record<string, unknown>, positional: string[] = []): IncomingEvent => {
  const parsed = Object.fromEntries(Object.entries(flags).flatMap(([key, value]) => {
    const camel = key.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())
    return camel === key ? [[key, value]] : [[key, value], [camel, value]]
  }))
  return IncomingEvent.create({
    source: { platform: 'node_console', rawEvent: {}, rawContext: {} },
    metadata: { ...parsed, _extra: positional, _script: 'stone', _task: 'mcp' }
  })
}

let stderr: string[] = []

/** Run `stone mcp` with these flags inside a project, and return what it wrote to stderr. */
async function runIn (root: string, flags: Record<string, unknown>, config: Record<string, unknown> = {}, positional: string[] = []): Promise<string> {
  stderr = []
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => { stderr.push(String(chunk)); return true })
  await makeCommand(config).handle(eventFor(flags, positional))
  return stderr.join('')
}

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

describe('stone mcp --init', () => {
  it('with no assistant flag registers the server in .mcp.json and writes nothing else, as it always did', async () => {
    const root = makeProject()
    const before = tree(root)

    const output = await runIn(root, { init: true })

    expect(output).toBe(`mcp: registered this server in ${join(root, '.mcp.json')}\n`)
    const after = tree(root)
    expect(Object.keys(after).filter((path) => before[path] === undefined)).toEqual(['.mcp.json'])
    expect(JSON.parse(after['.mcp.json'])).toEqual({ mcpServers: { stone: { command: 'npx', args: ['stone', 'mcp'] } } })

    expect(await runIn(root, { init: true })).toBe(`mcp: ${join(root, '.mcp.json')} already registers this server\n`)
  })

  it('declares every assistant flag, --all, --dry-run and --force', () => {
    const declared: string[] = []
    const yargs = { option: (name: string) => { declared.push(name); return yargs } }
    mcpCommandOptions.options?.(yargs as never)
    expect(declared).toEqual(expect.arrayContaining(['init', 'claude', 'cursor', 'codex', 'copilot', 'gemini', 'antigravity', 'agents', 'all', 'dry-run', 'force', 'name', 'quiet']))
  })

  it('with --claude installs the MCP entry, the skills and CLAUDE.md, and prints a summary', async () => {
    const root = makeProject()

    const output = await runIn(root, { init: true, claude: true })

    expect(existsSync(join(root, '.claude/skills/stone-js/SKILL.md'))).toBe(true)
    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf-8')).mcpServers.stone.command).toBe('npx')
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).toContain(`version ${PACKAGE_VERSION}`)
    expect(output).toMatch(/created\s+CLAUDE\.md/)
    expect(output).toMatch(/\d+ created/)
  })

  it('lists in the context file exactly the tools the server registers, the project\'s own tools included', async () => {
    const root = makeProject()
    const own = { name: 'db_schema', description: 'Return the schema of one table. Reads the dev database.', handler: () => ({}) }

    await runIn(root, { init: true, claude: true }, { tools: [own] })

    const block = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    const registry = realTools([own])
    expect(registry.map((tool) => tool.name)).toEqual(expect.arrayContaining(['stone_search', 'stone_routes', 'stone_app', 'db_schema']))
    for (const tool of registry) { expect(block, tool.name).toContain(`\`${tool.name}\``) }
    expect(block).toContain('| `db_schema` | Return the schema of one table |')
  })

  it('lists stone_check in the context file, since the server registers it', async () => {
    const root = makeProject()

    await runIn(root, { init: true, claude: true })

    const block = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(realTools().map((tool) => tool.name)).toContain('stone_check')
    expect(block).toContain('`stone_check`')
  })

  it('lists a project tool that has no description, without inventing one', async () => {
    const root = makeProject()

    await runIn(root, { init: true, claude: true }, { tools: [{ name: 'quiet_tool', handler: () => ({}) }] })

    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).toContain('| `quiet_tool` | (no description) |')
  })

  it('does not list the report tools unless the project enables them', async () => {
    const without = makeProject()
    await runIn(without, { init: true, claude: true })
    expect(readFileSync(join(without, 'CLAUDE.md'), 'utf-8')).not.toContain('stone_report_bug')

    const withReport = makeProject()
    await runIn(withReport, { init: true, claude: true }, { report: { token: 'ghp_not-printed-anywhere', repo: 'me/app' } })
    const block = readFileSync(join(withReport, 'CLAUDE.md'), 'utf-8')
    expect(block).toContain('`stone_report_bug`')
    expect(block).not.toContain('ghp_not-printed-anywhere')
    expect(stderr.join('')).not.toContain('ghp_not-printed-anywhere')
  })

  it('with --dry-run writes nothing and says what it would do', async () => {
    const root = makeProject()
    const before = tree(root)

    const output = await runIn(root, { init: true, claude: true, cursor: true, 'dry-run': true, dryRun: true })

    expect(tree(root)).toEqual(before)
    expect(output).toContain('would create')
    expect(output).toContain('dry run')
  })

  it('with --all installs for every assistant, and --force is accepted', async () => {
    const root = makeProject()

    await runIn(root, { init: true, all: true, force: true })

    for (const file of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.github/copilot-instructions.md', '.cursor/rules/stone-js.mdc', '.codex/config.toml', '.gemini/settings.json', '.agents/mcp_config.json', '.cursor/mcp.json']) {
      expect(existsSync(join(root, file)), file).toBe(true)
    }
  })

  it('stops with an error, and writes nothing, when a context file is damaged', async () => {
    const root = makeProject({ 'CLAUDE.md': '<!-- stone-js:begin (managed by stone mcp --init, version 0.8.1) -->\n' })
    const before = tree(root)

    await expect(runIn(root, { init: true, claude: true, cursor: true })).rejects.toThrow(McpDevError)

    expect(tree(root)).toEqual(before)
    expect(stderr.join('')).toContain('refused')
  })

  it.each([
    [{ init: true, all: true, claude: true }, /--all already installs for every assistant: remove --claude/],
    [{ claude: true }, /--claude only applies together with --init/],
    [{ 'dry-run': true }, /--dry-run only applies together with --init/],
    [{ dryRun: true, force: true, all: true }, /--all, --dry-run, --force only apply together with --init/],
    [{ init: true, cluade: true }, /Unknown option --cluade for stone mcp --init/],
    [{ init: true, claude: true, 'dry-runn': true }, /Unknown option --dry-runn for stone mcp --init/],
    [{ init: true, 'dry-run': true }, /--dry-run applies to an assistant install: name an assistant/],
    [{ init: true, force: true, dryRun: true }, /--dry-run, --force apply to an assistant install/]
  ])('rejects the combination %j with a clear error', async (flags, message) => {
    const root = makeProject()
    const before = tree(root)

    await expect(runIn(root, flags)).rejects.toThrow(message)

    expect(tree(root)).toEqual(before)
  })

  it('rejects a word where a flag belongs (stone mcp --init claude), and names the flag it probably meant', async () => {
    const root = makeProject()
    const before = tree(root)

    await expect(runIn(root, { init: true }, {}, ['claude'])).rejects.toThrow(/Unexpected argument claude.*--claude/)

    expect(tree(root)).toEqual(before)
  })

  it('does not take the keys the adapter adds for options of the user', async () => {
    const root = makeProject()

    const output = await runIn(root, { init: true })

    expect(output).toContain('mcp: registered this server in')
    expect(eventFor({ init: true }).metadata).toMatchObject({ _extra: [], _script: 'stone', _task: 'mcp' })
  })

  it('works from a subfolder of a monorepo: it installs where the command runs', async () => {
    const repo = makeProject({ 'pnpm-workspace.yaml': 'packages:\n  - apps/*\n' })
    const app = join(repo, 'apps/api')
    writeFiles(app, { 'package.json': JSON.stringify({ name: 'api' }) })

    await runIn(app, { init: true, agents: true })

    expect(existsSync(join(app, 'AGENTS.md'))).toBe(true)
    expect(existsSync(join(repo, 'AGENTS.md'))).toBe(false)
  })
})

import { Sandbox } from './sandbox'
import { planMcp } from './mcpConfig'
import { upsertBlock } from './managedBlock'
import { Target, TARGETS } from './targets'
import { readProjectFacts } from './projectFacts'
import { renderContextBlock } from './contextBlock'
import { discoverSkills, planSkill, Skill } from './skills'
import { findPackageRoot, packageSkillsDir, packageVersion } from './packageInfo'
import { AssistantId, AssistantInitResult, Outcome, Plan, ReportEntry, ToolSummary } from './declarations'

/** What `initForAssistants` needs. */
export interface AssistantInitOptions {
  /** The project root: the only place anything is read from or written to. */
  root: string
  /** The assistants to install for. */
  targets: AssistantId[]
  /** Report what would be done and write nothing. */
  dryRun?: boolean
  /** Take over a skill folder that was not installed by this command, replacing the files it ships. */
  force?: boolean
  /** The MCP server's own tool registry, which the context file lists. */
  tools?: ToolSummary[]
  /** The version to stamp (defaults to the installed package's). */
  version?: string
  /** The skills to install (defaults to the installed package's `skills/` folder). */
  skillsDir?: string
}

/** Files that more than one assistant uses are planned once, and report every assistant that asked. */
function unique<T> (targets: Target[], key: (target: Target) => string, build: (first: Target, asked: AssistantId[]) => T): T[] {
  const groups = new Map<string, Target[]>()
  for (const target of targets) { groups.set(key(target), [...(groups.get(key(target)) ?? []), target]) }
  return [...groups.values()].map((group) => build(group[0], group.map((target) => target.id)))
}

/** An entry for something that could not be done, so the report says what and why. */
function refusal (kind: ReportEntry['kind'], path: string, targets: AssistantId[], reason: string): Plan {
  return { entry: { kind, path, outcome: 'refused', targets, notes: [reason] }, writes: [], removes: [] }
}

/**
 * Plan one unit of work. Anything that goes wrong while reading what is there (a path that leaves the
 * project, a file that is a folder, a permission) becomes a refusal that says so, so it stops the
 * install before anything is written instead of crashing in the middle of it.
 */
function attempt (kind: ReportEntry['kind'], path: string, targets: AssistantId[], plan: () => Plan): Plan {
  try {
    return plan()
  } catch (error: unknown) {
    return refusal(kind, path, targets, (error as Error).message)
  }
}

/** The lines the report prints for one entry. */
function describe (entry: ReportEntry, dryRun: boolean): string[] {
  const verbs: Record<Outcome, string> = {
    created: dryRun ? 'would create' : 'created',
    updated: dryRun ? 'would update' : 'updated',
    unchanged: 'unchanged',
    skipped: 'skipped',
    refused: 'refused'
  }
  return [`  ${verbs[entry.outcome].padEnd(13)}${entry.path}`, ...entry.notes.map((note) => `               ${note}`)]
}

/** `3 created, 1 skipped`: only what happened. */
function summarize (entries: ReportEntry[], dryRun: boolean): string {
  const words: Record<Outcome, string> = {
    created: dryRun ? 'to create' : 'created',
    updated: dryRun ? 'to update' : 'updated',
    unchanged: 'unchanged',
    skipped: 'skipped',
    refused: 'refused'
  }
  const order: Outcome[] = ['created', 'updated', 'unchanged', 'skipped', 'refused']
  return order
    .map((outcome) => ({ outcome, count: entries.filter((entry) => entry.outcome === outcome).length }))
    .filter(({ count }) => count > 0)
    .map(({ outcome, count }) => `${String(count)} ${words[outcome]}`)
    .join(', ')
}

/** What the last line of the report says the run came to. */
function outcomeOf (entries: ReportEntry[], refused: boolean, dryRun: boolean): string {
  if (refused) { return dryRun ? 'refused, a real run would write nothing' : 'refused, nothing was written' }
  return `${dryRun ? 'dry run, nothing was written: ' : ''}${summarize(entries, dryRun)}`
}

/**
 * Install what an AI assistant needs to help build with Stone.js, inside the project root: the MCP
 * server entry in the assistant's own project file, the skills the installed package ships, and a
 * context file made of a block this command manages.
 *
 * It plans before it writes. Every file is read and every outcome decided first, and when anything
 * cannot be done safely (a damaged marker, a file that is not valid JSON, a path that leaves the
 * project) nothing at all is written, so a refusal never leaves half an install. Running it again
 * changes nothing, and it never deletes a file it did not install.
 *
 * @param options - The project, the assistants and the switches.
 * @returns What was done (or would be), and the summary to print.
 * @throws {Error} If the root does not exist, or the package's own files cannot be found.
 */
export function initForAssistants (options: AssistantInitOptions): AssistantInitResult {
  const { root, targets: ids, dryRun = false, force = false, tools = [] } = options
  const sandbox = new Sandbox(root)
  const version = options.version ?? packageVersion(findPackageRoot())
  const { skills, problems } = discoverSkills(options.skillsDir ?? packageSkillsDir())
  const facts = readProjectFacts(root)
  const targets = [...new Set(ids)].map((id) => TARGETS[id])

  // 1. The MCP entry, once per file.
  const mcp = unique(targets, (target) => target.mcp.path, (first, asked) =>
    attempt('mcp', first.mcp.path, asked, () => planMcp(sandbox, first.mcp, version, asked)))

  // 2. The skills, once per folder.
  const installed = new Map<string, Skill[]>()
  const skillPlans = unique(targets, (target) => target.skillsDir, (first, asked) => {
    const guard = attempt('skill', first.skillsDir, asked, () => { sandbox.resolve(first.skillsDir); return { entry: { kind: 'skill', path: first.skillsDir, outcome: 'unchanged', targets: asked, notes: [] }, writes: [], removes: [] } })
    if (guard.entry.outcome === 'refused') { return [guard] }
    const plans = skills.map((skill) => attempt('skill', `${first.skillsDir}/${skill.name}`, asked, () => planSkill(sandbox, first.skillsDir, skill, { version, force, targets: asked })))
    installed.set(first.skillsDir, skills.filter((_skill, index) => plans[index].entry.outcome !== 'skipped' && plans[index].entry.outcome !== 'refused'))
    return plans
  }).flat()

  // 3. The context file, once per file, and once per real file when two paths lead to the same one.
  const seen = new Map<string, string>()
  const context = unique(targets, (target) => target.context.path, (first, asked) => attempt('context', first.context.path, asked, () => {
    const path = first.context.path
    const real = sandbox.real(path)
    const kind = sandbox.kind(path)
    const entry: ReportEntry = { kind: 'context', path, outcome: 'unchanged', targets: asked, notes: [] }
    const plan: Plan = { entry, writes: [], removes: [] }

    if (seen.has(real)) {
      entry.outcome = 'skipped'
      entry.notes.push(`it is the same file as ${seen.get(real) as string} (a symlink), which already holds the block`)
      return plan
    }
    seen.set(real, path)

    if (kind === 'dir' || kind === 'other') { return refusal('context', path, asked, `${path} is not a file`) }

    const existing = sandbox.readText(path)
    const lines = renderContextBlock({ facts, skillsDir: first.skillsDir, skills: (installed.get(first.skillsDir) ?? skills).map(({ name, description }) => ({ name, description })), tools, version })
    const upsert = upsertBlock(existing, lines, 'html', version, first.context.header)

    if ('damaged' in upsert) {
      return refusal('context', path, asked, `the managed block in it is damaged (${upsert.damaged}). Fix or delete its stone-js:begin and stone-js:end lines and run the command again; nothing was guessed.`)
    }
    if (upsert.text !== existing) {
      entry.outcome = existing === undefined ? 'created' : 'updated'
      plan.writes.push({ path, content: upsert.text })
    }
    return plan
  }))

  // 4. What the package ships that could not be installed at all.
  const left = problems.map((problem): Plan => ({
    entry: { kind: 'skill', path: problem.name.length > 0 ? `skills/${problem.name}` : 'skills', outcome: 'skipped', targets: [], notes: [problem.reason] },
    writes: [],
    removes: []
  }))

  const plans = [...mcp, ...context, ...skillPlans, ...left]
  const entries = plans.map((plan) => plan.entry)
  const refused = entries.some((entry) => entry.outcome === 'refused')

  if (!dryRun && !refused) {
    for (const plan of plans) {
      plan.writes.forEach((write) => { sandbox.write(write.path, write.content) })
      plan.removes.forEach((path) => { sandbox.remove(path) })
    }
  }

  const lines = [`mcp: ${dryRun ? 'dry run for' : 'installing for'} ${targets.map((target) => target.id).join(', ')}${dryRun ? ', nothing will be written' : ''}`]
  // A refusal writes nothing, so what the other lines say is what a run would have done.
  entries.forEach((entry) => lines.push(...describe(entry, dryRun || refused)))
  lines.push(`mcp: ${outcomeOf(entries, refused, dryRun)}`)
  targets.forEach((target) => { if (target.note !== undefined) { lines.push(`mcp: ${target.note}`) } })
  if (!dryRun && !refused && entries.some((entry) => entry.outcome === 'created' || entry.outcome === 'updated')) {
    lines.push('mcp: restart your assistant session so it picks the new files up')
  }

  return { entries, refused, text: `${lines.join('\n')}\n` }
}

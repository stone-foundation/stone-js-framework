import { createHash } from 'node:crypto'
import { Sandbox } from './sandbox'
import { join } from 'node:path'
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { AssistantId, Plan, PlannedWrite, ReportEntry } from './declarations'

/** The file inside an installed skill folder that says this command installed it, and what. */
export const STAMP_FILE = '.stone-js-install.json'

/** What the stamp says about who installed the folder. */
const INSTALLED_BY = '@stone-js/mcp-dev'

/** A skill's name is also its folder, which assistants require to be lowercase words joined by hyphens. */
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const MAX_NAME = 64

/** One file of a skill, relative to the skill folder with `/` separators. */
export interface SkillFile {
  path: string
  bytes: Buffer
}

/** A skill the installed package ships. */
export interface Skill {
  name: string
  /** The `description` of its front matter, when it is on one line. */
  description?: string
  files: SkillFile[]
  /** What was left out of it, and why. */
  notes: string[]
}

/** A folder of the package's `skills/` that is not installed, and why. */
export interface SkillProblem {
  name: string
  reason: string
}

/** Sort by code point, so what is written does not depend on the machine's language settings. */
export const byName = (a: string, b: string): number => (a < b ? -1 : 1)

/** The hash a stamp records for a file. */
function hash (bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** One line of a skill's front matter, without quotes. */
function frontMatterValue (text: string, key: string): string | undefined {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const line = new RegExp(String.raw`^${key}:[ \t]*(.*?)[ \t]*$`, 'm').exec(block)?.[1]
  if (line === undefined || line.length === 0 || /^[>|]/.test(line)) { return undefined }
  return /^(["']).*\1$/.test(line) ? line.slice(1, -1) : line
}

/** Every regular file under a folder, in a stable order; a link is not followed and is reported. */
function walk (dir: string, prefix: string, notes: string[]): SkillFile[] {
  const files: SkillFile[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => byName(a.name, b.name))) {
    const path = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
    const absolute = join(dir, entry.name)
    if (entry.name === '.DS_Store' || entry.name === STAMP_FILE) { continue }
    if (lstatSync(absolute).isSymbolicLink()) {
      notes.push(`${path} is a symlink and was not copied`)
    } else if (entry.isDirectory()) {
      files.push(...walk(absolute, path, notes))
    } else if (entry.isFile()) {
      files.push({ path, bytes: readFileSync(absolute) })
    }
  }
  return files
}

/**
 * Read the skills a package ships, at run time, so a skill added in a later release is installed
 * without this code changing. A folder is a skill when it holds a `SKILL.md`; one whose name is not
 * valid, or differs from the `name` in its front matter, is reported and left out, because the
 * assistants that read it require the two to match.
 *
 * @param dir - The package's `skills/` folder.
 * @returns The skills, and the folders that were left out.
 */
export function discoverSkills (dir: string): { skills: Skill[], problems: SkillProblem[] } {
  const skills: Skill[] = []
  const problems: SkillProblem[] = []
  if (!existsSync(dir)) { return { skills, problems: [{ name: '', reason: `no skills folder at ${dir}` }] } }

  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => byName(a.name, b.name))) {
    const folder = join(dir, entry.name)
    if (!entry.isDirectory() || !existsSync(join(folder, 'SKILL.md'))) { continue }

    const notes: string[] = []
    const files = walk(folder, '', notes)
    const text = files.find((file) => file.path === 'SKILL.md')?.bytes.toString('utf-8') ?? ''
    const declared = frontMatterValue(text, 'name')

    if (!SKILL_NAME.test(entry.name) || entry.name.length > MAX_NAME) {
      problems.push({ name: entry.name, reason: 'the folder name must be lowercase letters, digits and hyphens, at most 64 characters' })
    } else if (declared !== entry.name) {
      problems.push({ name: entry.name, reason: `the name in SKILL.md (${declared ?? 'none'}) must match the folder name` })
    } else {
      skills.push({ name: entry.name, description: frontMatterValue(text, 'description'), files, notes })
    }
  }

  return { skills, problems }
}

/** What an existing stamp says, or `undefined` when there is none or it is not ours. */
function readStamp (text: string | undefined): Record<string, string> | undefined {
  if (text === undefined) { return undefined }
  try {
    const stamp = JSON.parse(text) as { installedBy?: unknown, files?: unknown }
    if (stamp.installedBy !== INSTALLED_BY || typeof stamp.files !== 'object' || stamp.files === null) { return undefined }
    // The stamp is a file of the project, so it is read as data: a name that leaves the skill's folder makes it not ours.
    const files = stamp.files as Record<string, string>
    return Object.keys(files).every((file) => !file.startsWith('/') && !file.includes('\\') && !file.split('/').some((part) => part === '..' || part === '.' || part === '')) ? files : undefined
  } catch {
    return undefined
  }
}

/** What the steps of planning one skill share: where it goes, what is there, and the plan being made. */
interface SkillPlanning {
  skill: Skill
  path: string
  force: boolean
  entry: ReportEntry
  plan: Plan
  /** The bytes a file of the skill has in the project now, or `undefined` when it is not there. */
  current: (file: string) => Buffer | undefined
  /** The hashes the stamp recorded, when the folder is one this command installed. */
  recorded: Record<string, string> | undefined
}

/** A folder in the skill's place that this command did not install: left alone, with what to do about it. */
function leaveAlone ({ skill, entry, plan, current }: SkillPlanning): Plan {
  const identical = skill.files.every((file) => current(file.path)?.equals(file.bytes) === true)

  entry.outcome = 'skipped'
  entry.notes.push(identical
    ? 'it holds the files this skill ships but was not installed by stone mcp --init; --force takes it over'
    : 'it exists and was not installed by stone mcp --init; --force replaces the files this skill ships')
  return plan
}

/**
 * Plan the files the skill ships: write what is missing, and what changed unless the developer edited
 * it since (the stamp holds the hash that was installed), which `force` overrides.
 *
 * @param planning - The skill being planned.
 * @param files - The hash to record for each file; a file the developer keeps records what they have.
 * @returns The writes.
 */
function planShippedFiles ({ skill, path, force, entry, current, recorded }: SkillPlanning, files: Record<string, string>): PlannedWrite[] {
  const writes: PlannedWrite[] = []

  for (const file of skill.files) {
    const bytes = current(file.path)
    const target = `${path}/${file.path}`
    files[file.path] = hash(file.bytes)

    if (bytes === undefined) {
      writes.push({ path: target, content: file.bytes })
    } else if (!bytes.equals(file.bytes)) {
      const untouched = recorded?.[file.path] === hash(bytes)
      if (untouched || force) {
        writes.push({ path: target, content: file.bytes })
      } else {
        // Keep what the developer has, and keep remembering it is theirs.
        files[file.path] = recorded?.[file.path] ?? hash(bytes)
        entry.notes.push(`${file.path} was edited here and was kept; --force replaces it`)
      }
    }
  }

  return writes
}

/** Plan the removal of what an earlier install wrote and the skill no longer ships, unless it was edited since. */
function planStaleFiles ({ skill, path, entry, plan, current, recorded }: SkillPlanning, files: Record<string, string>): void {
  for (const [file, installed] of Object.entries(recorded ?? {})) {
    const bytes = skill.files.some((shipped) => shipped.path === file) ? undefined : current(file)
    if (bytes === undefined) { continue }

    if (hash(bytes) === installed) {
      plan.removes.push(`${path}/${file}`)
    } else {
      entry.notes.push(`${file} is no longer shipped, but it was edited here and was kept`)
      files[file] = installed
    }
  }
}

/** The text of the stamp: who installed the folder, which version, and the hash of each file, in a stable order. */
function stampOf (version: string, files: Record<string, string>): string {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => byName(a, b)))
  return `${JSON.stringify({ installedBy: INSTALLED_BY, version, files: sorted }, null, 2)}\n`
}

/**
 * Decide what installing one skill into one folder does: write what is missing or changed, never
 * remove anything but a file this command installed that nobody edited.
 *
 * A folder is ours when it carries the stamp. Without it, the folder is the developer's and is left
 * alone unless `force` is set, which replaces only the files the skill ships. Inside one of ours, a
 * file the developer edited since is kept, because the stamp holds the hash that was installed.
 *
 * @param sandbox - The project folder.
 * @param skillsDir - The assistant's skills folder, relative to the project.
 * @param skill - The skill to install.
 * @param context - The version to stamp, `force`, and the assistants that asked.
 * @returns The plan for this skill.
 */
export function planSkill (
  sandbox: Sandbox,
  skillsDir: string,
  skill: Skill,
  context: { version: string, force: boolean, targets: AssistantId[] }
): Plan {
  const path = `${skillsDir}/${skill.name}`
  const entry: ReportEntry = { kind: 'skill', path, outcome: 'unchanged', targets: context.targets, notes: [...skill.notes] }
  const plan: Plan = { entry, writes: [], removes: [] }

  const kind = sandbox.kind(path)
  if (kind === 'other' || kind === 'file') {
    entry.outcome = 'skipped'
    entry.notes.push('a file with this name is in the way')
    return plan
  }

  const planning: SkillPlanning = {
    skill,
    path,
    force: context.force,
    entry,
    plan,
    current: (file) => sandbox.readBytes(`${path}/${file}`),
    recorded: readStamp(sandbox.readText(`${path}/${STAMP_FILE}`))
  }

  if (kind === 'dir' && planning.recorded === undefined && !context.force) { return leaveAlone(planning) }

  const files: Record<string, string> = {}
  const writes = planShippedFiles(planning, files)
  planStaleFiles(planning, files)

  const stamp = stampOf(context.version, files)
  if (sandbox.readText(`${path}/${STAMP_FILE}`) !== stamp) { writes.push({ path: `${path}/${STAMP_FILE}`, content: stamp }) }

  plan.writes.push(...writes)
  if (writes.length > 0 || plan.removes.length > 0) { entry.outcome = kind === 'dir' ? 'updated' : 'created' }
  return plan
}

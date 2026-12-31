import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'
import { BENCH_DIR } from './tasks.mjs'
import { listFiles } from './fsutil.mjs'
import { installedVersion, npmInstall } from './project.mjs'
import { run } from './shell.mjs'

/** The skills this checkout ships, used unless told otherwise. */
export const WORKSPACE_SKILLS_DIR = join(BENCH_DIR, '..', '..', 'stone-js-mcp-dev', 'skills')

/** Where an assistant looks for skills, inside the project. */
export const DEFAULT_SKILLS_DIR = '.claude/skills'

/** The files an assistant reads as standing instructions for a project. */
const CONTEXT_FILES = ['AGENTS.md', 'CLAUDE.md']

/**
 * The skills inside a directory: each is a folder holding a `SKILL.md`.
 *
 * @param {string} dir - The directory.
 * @returns {string[]} The skill names.
 */
export function listSkills (dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, 'SKILL.md')))
    .sort()
}

/**
 * A fingerprint of some files: their names and contents, so two runs can tell they used the same text.
 *
 * @param {string} root - The directory the paths are relative to.
 * @param {string[]} files - The relative paths.
 * @returns {string} The first 12 hex digits of a SHA-256.
 */
export function fingerprint (root, files) {
  const hash = createHash('sha256')
  for (const file of [...files].sort()) {
    hash.update(file)
    hash.update('\0')
    hash.update(readFileSync(join(root, file)))
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 12)
}

/**
 * What the `with` arm gives an assistant.
 *
 * In order, the way a person following our instructions would do it:
 *
 * 1. install `@stone-js/mcp-dev` from the registry (or from `mcpDev`, for example a tarball of this
 *    checkout made with `pnpm pack`), as a development dependency;
 * 2. run `npx stone mcp --init`, which registers the server in `.mcp.json` and, in a release that ships
 *    them, also installs the context file and the skills;
 * 3. when `skills` names a directory, install those skills; otherwise, when step 2 installed none, use
 *    the skills of this checkout, and failing that those of the installed package;
 * 4. when `contextFile` is given, install it as `AGENTS.md` and `CLAUDE.md`.
 *
 * What was installed is returned, with a fingerprint of the text, and goes into the result line: a
 * score without the version of what produced it cannot be compared with another.
 *
 * @param {string} projectDir - The project.
 * @param {string} logDir - Where to write the logs.
 * @param {{ skills?: string, skillsDir?: string, contextFile?: string, mcpDev?: string, stoneVersion?: string }} [options] - The options.
 * @returns {Promise<{ mcpDev: string|null, skillsSource: string, skills: string[], skillsDir: string, skillsHash: string|null, contextFiles: string[], contextHash: string|null }>} What was installed.
 * @throws {Error} When a step fails: that is an infrastructure failure, never a result.
 */
export async function provisionWithArm (projectDir, logDir, options = {}) {
  const skillsDir = options.skillsDir ?? DEFAULT_SKILLS_DIR
  const target = join(projectDir, skillsDir)

  const spec = options.mcpDev ?? `@stone-js/mcp-dev@${options.stoneVersion ?? installedVersion(projectDir, '@stone-js/core') ?? 'latest'}`
  await npmInstall(projectDir, join(logDir, 'provision-install.log'), ['--save-dev', spec])

  const init = await run('npx stone mcp --init', { cwd: projectDir, timeoutMs: 120_000, logFile: join(logDir, 'provision-init.log') })
  if (init.code !== 0) throw new Error(`"npx stone mcp --init" failed (exit ${String(init.code)}). See ${join(logDir, 'provision-init.log')}\n${init.output.slice(-1500)}`)

  const installedByInit = listSkills(target)
  let skillsSource = 'init'
  if (options.skills !== undefined) {
    skillsSource = options.skills
    copySkills(options.skills, target)
  } else if (installedByInit.length === 0) {
    const shipped = join(projectDir, 'node_modules', '@stone-js', 'mcp-dev', 'skills')
    const fromCheckout = existsSync(WORKSPACE_SKILLS_DIR)
    skillsSource = fromCheckout ? 'workspace' : 'package'
    copySkills(fromCheckout ? WORKSPACE_SKILLS_DIR : shipped, target)
  }

  if (options.contextFile !== undefined) {
    for (const name of CONTEXT_FILES) cpSync(options.contextFile, join(projectDir, name))
  }

  const skills = listSkills(target)
  const contextFiles = CONTEXT_FILES.filter((name) => existsSync(join(projectDir, name)))
  return {
    mcpDev: installedVersion(projectDir, '@stone-js/mcp-dev'),
    skillsSource,
    skills,
    skillsDir,
    skillsHash: skills.length === 0 ? null : fingerprint(target, listFiles(target)),
    contextFiles,
    contextHash: contextFiles.length === 0 ? null : fingerprint(projectDir, contextFiles)
  }
}

/**
 * Copy the skills of a directory (each a folder with a `SKILL.md`) into a project.
 *
 * @param {string} from - The directory holding the skills.
 * @param {string} to - The project's skills directory.
 * @throws {Error} When the directory holds no skill.
 */
function copySkills (from, to) {
  const skills = listSkills(from)
  if (skills.length === 0) throw new Error(`No skill (a folder holding a SKILL.md) in ${relative(process.cwd(), from) || from}`)
  mkdirSync(to, { recursive: true })
  for (const name of skills) cpSync(join(from, name), join(to, name), { recursive: true })
}

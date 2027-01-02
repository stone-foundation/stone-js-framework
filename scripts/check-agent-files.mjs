#!/usr/bin/env node
/**
 * Keeps the files that brief an LLM agent (and a human reading over its shoulder) honest.
 *
 * The repository root carries `AGENTS.md` (canonical), `CLAUDE.md` (a one-line import of it, then
 * Claude Code specifics), a reviewer agent and six contributor skills under `.claude/`. They are
 * prose, so nothing else fails when they rot: a renamed script, a package that has no row in the map,
 * a skill nobody lists, a path that moved. An agent trusts them more than it trusts its own memory,
 * which makes a stale line worse than a missing one. This is the referee.
 *
 * It enforces the contract those files were written to (names and headings are fixed so that a script
 * can read them):
 *
 *   - `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `MONOREPO.md`, `.claude/agents/reviewer.md` and the
 *     six `contrib-*` skills exist (the names are the constants below; adding one is a one-line edit
 *     here, in the same pull request, which is the point of a ratchet).
 *   - `AGENTS.md` has the five second-level headings: Repository map, Commands, Skills and agents,
 *     Rules that hold, Rules that are conventions.
 *   - The repository map is a table whose first column is one directory in backticks. Every top-level
 *     `stone*` directory that holds a `package.json` is in it, so are `api`, `scripts`, `.changeset`
 *     and `.github`, and every directory it names exists.
 *   - Every `pnpm run <x>` or `pnpm <x>` that `AGENTS.md`, `CLAUDE.md` or a file under `.claude/`
 *     writes in backticks (or in a fenced block) names a script the root `package.json` has. A command
 *     that starts with a flag (`pnpm --filter ...`, `pnpm -r ...`) runs in a package and is not read,
 *     nor is a pnpm built-in (`install`, `exec`, `add`...).
 *   - `CLAUDE.md` starts with `@AGENTS.md`.
 *   - Each agent and skill file has front matter whose `name` equals its file name (agent) or its
 *     directory name (skill) and a non-empty `description`. The reviewer has no `Edit`, `Write` or
 *     `NotebookEdit` tool: it is read-only by construction, and the file says so.
 *   - Every skill and agent is listed under `## Skills and agents` with its path in backticks and a
 *     line on when to use it, and every `.claude/` path listed there exists.
 *   - Under `## Rules that hold` every rule names, in backticks, the check that holds it (a command, a
 *     workflow, a script), and the section is not empty; `## Rules that are conventions` is not empty.
 *   - A path written in backticks that starts at a repository folder (`.github/...`, `scripts/...`,
 *     `stone-js-core/...`) exists. A path with a placeholder or a glob (`<pkg>`, `*`), and one that
 *     goes through a generated folder (`dist`, `docs`, `coverage`, `node_modules`, `.stone`), is not
 *     read.
 *   - No file under `.claude/`, nor `AGENTS.md` or `CLAUDE.md`, contains a long dash (U+2014 or
 *     U+2013), an email address other than the security contact, or a path under a macOS home
 *     folder (the folder that holds the user directories). The repository
 *     is public and these files are read by machines that repeat them.
 *
 * What it cannot see, and says so: whether a procedure in a skill is right, or whether a rule listed
 * as "held" is really held. The first is checked by following the skill once. The second is the
 * reviewer agent's job: it tries to break each held rule.
 *
 *   node scripts/check-agent-files.mjs [root]    # default: the repository root
 *   pnpm run check:agents
 *
 * One line per failure on stderr, `FAIL [rule] file:line: message`, exit 1 on any. Tested by
 * `pnpm run test:scripts` (a fixture repository in a temporary folder, one test per rule).
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_HEADINGS = ['Repository map', 'Commands', 'Skills and agents', 'Rules that hold', 'Rules that are conventions']
export const FIXED_FOLDERS = ['api', 'scripts', '.changeset', '.github']
export const SKILLS = [
  'contrib-fix-a-bug',
  'contrib-change-public-api',
  'contrib-add-a-package',
  'contrib-write-a-changeset',
  'contrib-open-a-pull-request',
  'contrib-verify-before-done'
]
export const AGENTS = ['reviewer']
export const ROOT_FILES = ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'MONOREPO.md']

const SECURITY_CONTACT = 'security@stonejs.dev'
const READ_ONLY_VIOLATIONS = ['Edit', 'Write', 'NotebookEdit']
const GENERATED = new Set(['dist', 'docs', 'coverage', 'node_modules', '.stone'])

/** What `pnpm <word>` means when the word is not a script of the root manifest. */
const PNPM_BUILTINS = new Set([
  'add', 'audit', 'bin', 'cache', 'config', 'create', 'dedupe', 'deploy', 'dlx', 'doctor', 'env', 'exec', 'fetch',
  'help', 'i', 'import', 'init', 'install', 'install-test', 'it', 'link', 'list', 'ln', 'ls', 'outdated', 'pack',
  'patch', 'patch-commit', 'patch-remove', 'prune', 'publish', 'rb', 'rebuild', 'remove', 'rm', 'root', 'self-update',
  'server', 'setup', 'store', 'un', 'uninstall', 'unlink', 'up', 'update', 'upgrade', 'why'
])

const LONG_DASH = /[\u2014\u2013]/
// A real top-level domain (letters), so a version range such as `create@0.9.0` is not an address.
const EMAIL = /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g
const USERS_PATH = /\/Users\//
const PLACEHOLDER = /[<>*{}$[\]|\s]/
const PATH_LIKE = /^\.?[\w-]+(?:\/\.?[\w.-]+)+\/?$/

/** The lines of a Markdown text, each with whether it sits inside a fenced block. */
function markdownLines (text) {
  let fence = null
  return text.split(/\r?\n/).map((line, index) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    let fenced = fence !== null
    if (marker !== undefined) {
      if (fence === null) {
        fence = marker[0]
        fenced = true
      } else if (marker[0] === fence) {
        fence = null
      }
    }
    return { text: line, number: index + 1, fenced, marker: marker !== undefined }
  })
}

/** The second-level sections of a Markdown text, by title, each with its lines (after the heading). */
function sectionsOf (text) {
  const sections = new Map()
  let current = null
  for (const line of markdownLines(text)) {
    const heading = !line.fenced && !line.marker ? /^##\s+(.+?)\s*$/.exec(line.text) : null
    if (heading !== null) {
      current = { title: heading[1], number: line.number, lines: [] }
      if (!sections.has(current.title)) sections.set(current.title, current)
    } else if (current !== null && /^#\s/.test(line.text) && !line.fenced) {
      current = null
    } else if (current !== null) {
      current.lines.push(line)
    }
  }
  return sections
}

/** The inline code spans of a line of prose. */
const spansOf = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].trim())

/** The cells of a table row, without the outer pipes. */
const cellsOf = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())

/** The list items of a section: `{ number, text }`, the text running on over the lines that continue the item. */
function bulletsOf (section) {
  const items = []
  let current = null
  for (const line of section.lines.filter((l) => !l.fenced)) {
    if (/^\s*(?:[-*]|\d+\.)\s/.test(line.text)) {
      current = { number: line.number, text: line.text }
      items.push(current)
    } else if (line.text.trim() === '') {
      current = null
    } else if (current !== null) {
      current.text += ` ${line.text.trim()}`
    }
  }
  return items
}

/** The front matter of a Markdown file as `{ key: value }`, or null when there is none. */
function frontMatterOf (text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (lines[0]?.trimEnd() !== '---') return null
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---')
  if (end === -1) return null

  const fields = {}
  let key = null
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line)
    if (match !== null) {
      key = match[1]
      fields[key] = match[2]
    } else if (key !== null && /^[ \t]+\S/.test(line)) {
      fields[key] = `${fields[key]} ${line.trim()}`
    }
  }
  for (const name of Object.keys(fields)) {
    fields[name] = fields[name].trim().replace(/^[>|][+-]?\s*/, '').replace(/^(["'])(.*)\1$/, '$2').trim()
  }
  return fields
}

/** The pnpm commands in a line: inside backticks in prose, or the line itself in a fenced block. */
function pnpmCommandsOf (line) {
  const code = line.fenced ? [line.text.replace(/^\s*\$\s+/, '').replace(/\s+#.*$/, '')] : spansOf(line.text)
  return code
    .flatMap((piece) => piece.split(/\s*(?:&&|\|\||;|\|)\s*/))
    .map((segment) => segment.trim())
    .filter((segment) => segment.startsWith('pnpm '))
}

/** The root script a pnpm command runs, or null when it runs something else (a flag, a built-in, a placeholder). */
function rootScriptOf (command) {
  const words = command.split(/\s+/).slice(1)
  const script = words[0] === 'run' || words[0] === 'run-script' ? words[1] : words[0]
  if (script === undefined || script.startsWith('-') || PLACEHOLDER.test(script)) return null
  if (words[0] !== 'run' && words[0] !== 'run-script' && PNPM_BUILTINS.has(script)) return null
  return script
}

const isFile = (path) => existsSync(path) && statSync(path).isFile()
const isDirectory = (path) => existsSync(path) && statSync(path).isDirectory()

/** The names in a directory, sorted, or nothing when there is no such directory. */
const listing = (path) => isDirectory(path) ? readdirSync(path).sort() : []

/** Every file under a folder, as paths relative to `root`, leaving out what a developer's machine adds. */
function walk (root, relative) {
  return listing(join(root, relative)).flatMap((name) => {
    const path = `${relative}/${name}`
    if (name === 'node_modules' || name === 'worktrees') return []
    if (isDirectory(join(root, path))) return walk(root, path)
    return name === 'settings.local.json' ? [] : [path]
  })
}

/**
 * Runs every check against a repository root.
 *
 * @param {string} root
 * @returns {{ rule: string, file: string, line?: number, message: string }[]}
 */
export function checkAgentFiles (root) {
  const failures = []
  const fail = (rule, file, message, line) => failures.push({ rule, file, line, message })
  const read = (file) => isFile(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null

  if (!isDirectory(root)) return [{ rule: 'root', file: root, message: 'is not a directory' }]

  // 1. The files the contract names.
  const contract = [...ROOT_FILES, ...AGENTS.map((name) => `.claude/agents/${name}.md`), ...SKILLS.map((name) => `.claude/skills/${name}/SKILL.md`)]
  for (const file of contract) {
    if (read(file) === null) fail('required-file', file, 'is named by the contract and does not exist')
  }

  const manifest = (() => {
    try { return JSON.parse(read('package.json') ?? '') } catch { return null }
  })()
  if (manifest === null) fail('root-manifest', 'package.json', 'is missing or is not valid JSON, so no script can be checked')
  const rootScripts = new Set(Object.keys(manifest?.scripts ?? {}))

  // 2. What is on disk under .claude/, and the front matter of each file.
  const agentFiles = listing(join(root, '.claude/agents')).filter((name) => name.endsWith('.md')).map((name) => `.claude/agents/${name}`)
  const skillDirs = listing(join(root, '.claude/skills')).filter((name) => isDirectory(join(root, '.claude/skills', name)))
  const skillFiles = []
  for (const dir of skillDirs) {
    const file = `.claude/skills/${dir}/SKILL.md`
    if (read(file) === null) fail('skill-file', `.claude/skills/${dir}`, 'has no SKILL.md')
    else skillFiles.push(file)
  }

  const described = [
    ...agentFiles.map((file) => ({ file, expected: file.replace(/^.*\//, '').replace(/\.md$/, ''), kind: 'agent' })),
    ...skillFiles.map((file) => ({ file, expected: file.split('/')[2], kind: 'skill' }))
  ]
  for (const { file, expected, kind } of described) {
    const fields = frontMatterOf(read(file))
    if (fields === null) {
      fail('front-matter', file, 'has no front matter (a first line of ---, then key: value lines, then ---)')
      continue
    }
    if (fields.name !== expected) {
      fail('front-matter', file, `has name "${fields.name ?? ''}", and a ${kind} called ${expected} needs name: ${expected}`)
    }
    if ((fields.description ?? '') === '') fail('front-matter', file, 'has no description, and the description is what an agent reads to decide to use it')
    if (kind === 'agent' && expected === 'reviewer') {
      const tools = (fields.tools ?? '').split(/[,\s]+/).filter((tool) => tool !== '')
      const writers = tools.filter((tool) => READ_ONLY_VIOLATIONS.includes(tool))
      if (writers.length > 0) fail('reviewer-read-only', file, `lists the tool ${writers.join(', ')}, and the reviewer changes nothing`)
    }
  }

  // 3. AGENTS.md and the sections that hold the contract.
  const agents = read('AGENTS.md')
  const sections = agents === null ? new Map() : sectionsOf(agents)
  if (agents !== null) {
    for (const title of REQUIRED_HEADINGS) {
      if (!sections.has(title)) fail('heading', 'AGENTS.md', `has no "## ${title}" heading`)
    }
  }

  // 3a. The repository map.
  const map = sections.get('Repository map')
  if (map !== undefined) {
    const rows = map.lines.filter((line) => !line.fenced && line.text.trimStart().startsWith('|'))
    const divider = rows.findIndex((line) => /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?$/.test(line.text.trim()))
    const body = rows.slice(divider === -1 ? 1 : divider + 1)
    const named = new Set()
    if (rows.length === 0) fail('map', 'AGENTS.md', 'Repository map has no table', map.number)
    for (const line of body) {
      const first = cellsOf(line.text)[0] ?? ''
      const directory = /^`([^`]+)`$/.exec(first)?.[1]?.replace(/\/$/, '')
      if (directory === undefined) {
        fail('map', 'AGENTS.md', 'a row of the repository map must start with one directory in backticks', line.number)
      } else {
        named.add(directory)
        if (directory.startsWith('/') || directory.split('/').includes('..') || !isDirectory(join(root, directory))) {
          fail('map', 'AGENTS.md', `the repository map names "${directory}", which is not a directory of the repository`, line.number)
        }
      }
    }
    const packages = listing(root).filter((name) => name.startsWith('stone') && isDirectory(join(root, name)) && isFile(join(root, name, 'package.json')))
    const folders = FIXED_FOLDERS.filter((name) => isDirectory(join(root, name)))
    for (const directory of [...packages, ...folders]) {
      if (!named.has(directory)) fail('map', 'AGENTS.md', `the repository map has no row for ${directory}`, map.number)
    }
  }

  // 3b. The skills and agents listing.
  const listed = sections.get('Skills and agents')
  if (listed !== undefined) {
    const entries = listed.lines.filter((line) => !line.fenced).flatMap((line) => spansOf(line.text).map((span) => ({ span: span.replace(/^\.\//, ''), line })))
    const paths = new Set(entries.map((entry) => entry.span))
    for (const file of [...agentFiles, ...skillFiles]) {
      if (!paths.has(file)) fail('listing', 'AGENTS.md', `${file} exists and is not listed under "## Skills and agents"`, listed.number)
    }
    for (const { span, line } of entries.filter((entry) => entry.span.startsWith('.claude/') && !PLACEHOLDER.test(entry.span))) {
      if (!isFile(join(root, span))) fail('listing', 'AGENTS.md', `lists ${span}, which does not exist`, line.number)
    }
    for (const item of bulletsOf(listed).filter((bullet) => spansOf(bullet.text).some((span) => span.startsWith('.claude/')))) {
      const words = item.text.replace(/`[^`]*`/g, ' ').split(/[^A-Za-z']+/).filter((word) => word.length > 0)
      if (words.length < 3) fail('listing', 'AGENTS.md', 'a skill or agent is listed with no line on when to use it', item.number)
    }
  }

  // 3c. The two lists of rules.
  const holds = sections.get('Rules that hold')
  if (holds !== undefined) {
    const rules = bulletsOf(holds)
    if (rules.length === 0) fail('rules', 'AGENTS.md', 'Rules that hold lists no rule', holds.number)
    for (const rule of rules.filter((item) => spansOf(item.text).length === 0)) {
      fail('rules', 'AGENTS.md', 'a held rule must name the check that holds it, in backticks (a command, a workflow or a script)', rule.number)
    }
  }
  const conventions = sections.get('Rules that are conventions')
  if (conventions !== undefined && bulletsOf(conventions).length === 0) {
    fail('rules', 'AGENTS.md', 'Rules that are conventions lists no rule', conventions.number)
  }

  // 4. CLAUDE.md imports AGENTS.md.
  const claude = read('CLAUDE.md')
  if (claude !== null && claude.replace(/^\uFEFF/, '').split(/\r?\n/)[0].trim() !== '@AGENTS.md') {
    fail('claude-import', 'CLAUDE.md', 'must start with the line @AGENTS.md', 1)
  }

  // 5. Commands and paths named in backticks, in every file that briefs an agent.
  const judgedByListing = new Set((listed?.lines ?? []).map((line) => line.number))
  const briefing = ['AGENTS.md', 'CLAUDE.md', ...walk(root, '.claude').filter((file) => file.endsWith('.md'))].filter((file) => read(file) !== null)
  const folders = new Set([...FIXED_FOLDERS, '.claude', ...listing(root).filter((name) => name.startsWith('stone'))])
  for (const file of briefing) {
    for (const line of markdownLines(read(file))) {
      for (const command of pnpmCommandsOf(line)) {
        const script = rootScriptOf(command)
        if (script !== null && manifest !== null && !rootScripts.has(script)) {
          fail('script', file, `\`${command}\` names the script "${script}", which the root package.json does not have`, line.number)
        }
      }
      // The listing rule has already judged the paths of "## Skills and agents".
      if (line.fenced || (file === 'AGENTS.md' && judgedByListing.has(line.number))) continue
      for (const span of spansOf(line.text)) {
        const path = span.replace(/:\d+(?:-\d+)?$/, '')
        if (!PATH_LIKE.test(path) || PLACEHOLDER.test(path)) continue
        const segments = path.replace(/\/$/, '').split('/')
        if (!folders.has(segments[0]) || segments.some((segment) => GENERATED.has(segment))) continue
        if (!existsSync(join(root, path))) fail('path', file, `names ${path}, which does not exist`, line.number)
      }
    }
  }

  // 6. Hygiene: what must never be in a public file that machines repeat.
  for (const file of ['AGENTS.md', 'CLAUDE.md', ...walk(root, '.claude')]) {
    const text = read(file)
    if (text === null || text.includes('\0')) continue
    text.split(/\r?\n/).forEach((content, index) => {
      if (LONG_DASH.test(content)) fail('hygiene', file, 'contains a long dash (U+2014 or U+2013): use a period, a comma, a colon or parentheses', index + 1)
      for (const email of content.match(EMAIL) ?? []) {
        if (email.toLowerCase() !== SECURITY_CONTACT) fail('hygiene', file, `contains an email address (${email}); only ${SECURITY_CONTACT} may appear`, index + 1)
      }
      if (USERS_PATH.test(content)) fail('hygiene', file, 'contains a home-folder path, which is a path on somebody\'s machine', index + 1)
    })
  }

  return failures
}

function main () {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'))
  console.log(`check-agent-files: ${root}`)
  const failures = checkAgentFiles(root)

  for (const { rule, file, line, message } of failures) {
    console.error(`FAIL [${rule}] ${file}${line === undefined ? '' : `:${line}`}: ${message}`)
  }
  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s). The contract is at the top of scripts/check-agent-files.mjs.`)
    process.exit(1)
  }
  console.log(`ok: ${REQUIRED_HEADINGS.length} headings, ${SKILLS.length} skills, ${AGENTS.length} agent, every rule passed.`)
}

const entry = process.argv[1]
if (entry !== undefined && realpathSync(resolve(entry)) === realpathSync(fileURLToPath(import.meta.url))) main()

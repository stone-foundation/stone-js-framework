import fsExtra from 'fs-extra'
import { simpleGit } from 'simple-git'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { CliError } from '../errors/CliError'
import { tmpPath } from '@stone-js/filesystem'
import { isAbsolute, join, resolve } from 'node:path'

const { existsSync, removeSync, copySync, readJsonSync, readdirSync, renameSync, writeFileSync } = fsExtra

/**
 * What a starter package ships its ignore file as.
 *
 * `npm pack` never includes a `.gitignore`, wherever it sits, so a starter package stages each one
 * as `_gitignore` (its `prepack` script) and the scaffolder renames it back. A starter linked from
 * git or a local folder keeps its real `.gitignore` and needs none of this.
 */
const STAGED_GITIGNORE = '_gitignore'

/**
 * The ignore file written when a starter has none of its own, so a project is never created
 * without one: the first `git add .` would otherwise commit `node_modules`.
 */
const DEFAULT_GITIGNORE = [
  '# Dependencies',
  'node_modules',
  '',
  '# Build output and Stone.js build files',
  'dist',
  '.stone',
  '',
  '# Environment',
  '.env',
  '.env.*',
  '',
  '# Tests',
  'coverage',
  '',
  '# Logs',
  'logs',
  '*.log',
  ''
].join('\n')

/**
 * The starter contract a package declares in its own `package.json`:
 *
 * ```jsonc
 * { "name": "@acme/stone-starters", "stone": { "starters": [
 *   { "value": "api", "title": "REST API", "tags": ["api"], "path": "api" }
 * ] } }
 * ```
 *
 * This is the ONLY thing the CLI knows about a starter — it lives in the starter, not here.
 */
export interface StarterEntry {
  /** Unique id (the questionnaire answer value). */
  value: string
  /** Display title. */
  title?: string
  /** One-line description. */
  description?: string
  /** Free-form tags (e.g. `api`, `spa`, `ssr`, `ssg`). */
  tags?: string[]
  /** Sub-path of the template inside the package (default `.`). */
  path?: string
}

/**
 * A starter entry resolved to a concrete local directory, ready to copy.
 */
export interface ResolvedStarter extends StarterEntry {
  /** The declaring package name (display group). */
  provider: string
  /** Absolute root directory of the fetched/installed package. */
  dir: string
}

/**
 * Context for fetching/collecting starters.
 */
export interface StarterFetchContext {
  /** Current working directory (for local links and auto-detection). */
  cwd: string
  /** Minimal logger. */
  output: { info: (message: string) => void }
}

/**
 * The built-in default starter link. It is just a LINK — the CLI stays agnostic; the actual
 * starter set is declared by that package's own `stone.starters` manifest.
 */
export const DEFAULT_STARTER_LINK = '@stone-js/starters'

/**
 * Resolves the starter links to use: those given via `--from` / `stone.createApp.starters`,
 * otherwise the single built-in default. Passing links never disables the user's other options.
 *
 * @param blueprint - The application blueprint.
 * @returns The starter links.
 */
export function resolveStarterLinks (blueprint: { get: <T>(key: string, fallback: T) => T }): string[] {
  const links = blueprint.get<string[]>('stone.createApp.starters', []) ?? []
  return links.length > 0 ? links : [DEFAULT_STARTER_LINK]
}

/**
 * Parses a starter link into a fetch descriptor.
 *
 * Supported: `github:owner/repo(#ref)`, any `*.git` / `git@` / `git+` URL, `npm:<pkg>`,
 * a bare npm package name (`@scope/x`, `x`), or a local path (`./x`, `/x`).
 *
 * @param link - The starter link.
 * @returns The parsed descriptor.
 */
export function parseStarterLink (link: string): { kind: 'git' | 'npm' | 'local', target: string, ref?: string } {
  if (link.startsWith('github:')) {
    const [repo, ref] = link.slice('github:'.length).split('#')
    return { kind: 'git', target: `https://github.com/${repo}.git`, ref }
  }
  if (link.endsWith('.git') || link.startsWith('git@') || link.startsWith('git+')) {
    return { kind: 'git', target: link.replace(/^git\+/, '') }
  }
  if (link.startsWith('npm:')) {
    return { kind: 'npm', target: link.slice('npm:'.length) }
  }
  if (link.startsWith('.') || isAbsolute(link)) {
    return { kind: 'local', target: link }
  }
  return { kind: 'npm', target: link }
}

/**
 * Fetches a starter link to a local directory and returns it with its `package.json`.
 *
 * @param link - The starter link.
 * @param context - The fetch context.
 * @returns The resolved directory and its package.json.
 * @throws {CliError} When the link cannot be fetched.
 */
export async function fetchStarter (link: string, context: StarterFetchContext): Promise<{ dir: string, packageJson: any }> {
  const parsed = parseStarterLink(link)

  if (parsed.kind === 'local') {
    const dir = resolve(context.cwd, parsed.target)
    return { dir, packageJson: readPackageJson(dir) }
  }

  if (parsed.kind === 'git') {
    const root = privateFetchDirectory('starter-git-')
    context.output.info(`Fetching starter from ${parsed.target}`)
    const options = parsed.ref !== undefined ? ['--depth', '1', '--branch', parsed.ref] : ['--depth', '1']
    await simpleGit(root).clone(parsed.target, 'starter', options)
    const dir = join(root, 'starter')
    return { dir, packageJson: readPackageJson(dir) }
  }

  // npm
  const prefix = privateFetchDirectory('starter-npm-')
  context.output.info(`Installing starter ${parsed.target}`)
  try {
    execFileSync('npm', ['install', parsed.target, '--prefix', prefix, '--no-save', '--no-audit', '--no-fund'], { stdio: 'inherit', shell: false })
  } catch (error: any) {
    throw new CliError(unresolvableLinkMessage(link), { cause: error })
  }
  const dir = join(prefix, 'node_modules', barePackageName(parsed.target))
  return { dir, packageJson: readPackageJson(dir) }
}

/**
 * The message shown when a link cannot be installed from npm.
 *
 * `--from` takes provider LINKS while `--starter` takes a starter ID, and a bare id passed to
 * `--from` is indistinguishable from an unscoped package name until npm answers 404. That
 * mistake is the likeliest reason to land here, so the message names it instead of leaving the raw
 * registry error as the only clue.
 *
 * @param link - The link that could not be installed.
 * @returns The error message.
 */
function unresolvableLinkMessage (link: string): string {
  const looksLikeAnId = !link.includes('/') && !link.includes(':') && !link.includes('.')
  const hint = looksLikeAnId
    ? `\nDid you mean \`--starter ${link}\`? \`--from\` expects a package or git link (e.g. @stone-js/blog-starters, github:owner/repo, ./local-dir), while \`--starter\` selects a starter by id inside a linked package.`
    : '\n`--from` expects a package or git link, e.g. @stone-js/blog-starters, github:owner/repo, npm:pkg, or a local path.'
  return `Could not install starter link "${link}".${hint}`
}

/**
 * Renders the available starters as a readable list, for error messages.
 *
 * @param starters - The resolved starters.
 * @returns One `  - id (provider)` line per starter, or a hint when there is none.
 */
export function formatStarterList (starters: ResolvedStarter[]): string {
  if (starters.length === 0) {
    return '  (none resolved: pass a link with `--from <link>` or install a starter package)'
  }
  return starters.map(({ value, provider }) => `  - ${value} (${provider})`).join('\n')
}

/**
 * Reads the starter entries a package declares in `package.json` -> `stone.starters`.
 * When none are declared, the whole package is treated as a single starter (path `.`),
 * so a plain template repo works with zero manifest.
 *
 * @param packageJson - The package's manifest.
 * @returns The declared starter entries.
 */
export function readStarterEntries (packageJson: any): StarterEntry[] {
  const declared = packageJson?.stone?.starters
  if (Array.isArray(declared) && declared.length > 0) {
    return declared as StarterEntry[]
  }
  return [{ value: packageJson?.name ?? 'default', title: packageJson?.name ?? 'default', path: '.' }]
}

/**
 * Fetches every link and expands each into its declared starter entries.
 *
 * @param links - The starter links.
 * @param context - The fetch context.
 * @returns The resolved starters.
 */
export async function collectStarters (links: string[], context: StarterFetchContext): Promise<ResolvedStarter[]> {
  const resolved: ResolvedStarter[] = []
  for (const link of links) {
    const { dir, packageJson } = await fetchStarter(link, context)
    for (const entry of readStarterEntries(packageJson)) {
      resolved.push({ ...entry, provider: packageJson?.name ?? link, dir })
    }
  }
  return resolved
}

/**
 * Auto-detects installed starter packages: any dependency whose `package.json` declares
 * `stone.starters`. This is the zero-config, plug-and-play path — install a starter pack and
 * it shows up, without passing any link.
 *
 * @param cwd - The project directory to scan.
 * @returns The auto-detected starters.
 */
export function autodetectStarters (cwd: string): ResolvedStarter[] {
  const rootPkg = readPackageJson(cwd, true)
  const deps = { ...rootPkg?.dependencies, ...rootPkg?.devDependencies }
  const resolved: ResolvedStarter[] = []

  for (const name of Object.keys(deps)) {
    const dir = join(cwd, 'node_modules', name)
    const packageJson = readPackageJson(dir, true)
    if (packageJson?.stone?.starters === undefined) { continue }
    for (const entry of readStarterEntries(packageJson)) {
      resolved.push({ ...entry, provider: name, dir })
    }
  }

  return resolved
}

/**
 * Returns every available starter (fetched links + auto-detected packages), memoised on the
 * blueprint so the questionnaire and the materialisation step never fetch twice.
 *
 * @param blueprint - The application blueprint (get/set).
 * @param context - The fetch context.
 * @returns The available starters.
 */
export async function getAvailableStarters (
  blueprint: { get: <T>(key: string, fallback: T) => T, set: (key: string, value: unknown) => unknown },
  context: StarterFetchContext
): Promise<ResolvedStarter[]> {
  const cached = blueprint.get<ResolvedStarter[] | undefined>('stone.createApp.available', undefined)
  if (cached !== undefined) { return cached }

  const collected = [
    ...await collectStarters(resolveStarterLinks(blueprint), context),
    ...autodetectStarters(context.cwd)
  ]

  blueprint.set('stone.createApp.available', collected)
  return collected
}

/**
 * Copies a resolved starter's files into the destination directory.
 *
 * A starter shipped through npm carries its ignore files as `_gitignore` (see
 * {@link STAGED_GITIGNORE}): each one gets its real name back, in place. When the project root ends
 * up with no ignore file at all, a safe default is written, so no project starts without one.
 *
 * @param starter - The resolved starter.
 * @param destDir - The destination directory.
 * @throws {CliError} When the starter directory/path does not exist.
 */
export function materializeStarter (starter: ResolvedStarter, destDir: string): void {
  const srcDir = join(starter.dir, starter.path ?? '.')
  if (!existsSync(srcDir)) {
    throw new CliError(`Starter "${starter.value}" from "${starter.provider}" was not found at ${srcDir}.`)
  }
  copySync(srcDir, destDir)
  restoreGitignores(destDir)

  if (!existsSync(join(destDir, '.gitignore'))) {
    writeFileSync(join(destDir, '.gitignore'), DEFAULT_GITIGNORE)
  }
}

/**
 * Renames every staged `_gitignore` under `dir` to `.gitignore`, `node_modules` and `.git` excluded.
 *
 * A real `.gitignore` already in the same directory wins and the staged copy is dropped: the real
 * file is what the starter's author wrote, the staged one only a copy of it.
 *
 * @param dir - The directory to walk.
 */
function restoreGitignores (dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)

    if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') {
      restoreGitignores(path)
    } else if (entry.isFile() && entry.name === STAGED_GITIGNORE) {
      const real = join(dir, '.gitignore')
      existsSync(real) ? removeSync(path) : renameSync(path, real)
    }
  }
}

/**
 * Reads a `package.json`, optionally tolerating a missing file (returns `undefined`).
 */
function readPackageJson (dir: string, optional = false): any {
  const file = join(dir, 'package.json')
  if (!existsSync(file)) {
    if (optional) { return undefined }
    throw new CliError(`No package.json found in starter at ${dir}.`)
  }
  return readJsonSync(file)
}

/**
 * The folders this process fetched starters into, removed when it exits.
 */
const fetchedRoots: string[] = []

/**
 * Creates the folder a starter is fetched into, and remembers it so it is removed at exit.
 *
 * The name is random and the mode is `0700`. Two scaffolds running at the same moment never share
 * a folder (a shared name made the second `npm install` fail half way), and on a machine other
 * people log in to, nobody can put a starter in the place the next scaffold reads from.
 *
 * @param prefix - What the folder name starts with.
 * @returns The path of the new folder.
 */
export function privateFetchDirectory (prefix: string): string {
  const root = mkdtempSync(tmpPath(prefix))
  if (fetchedRoots.length === 0) { process.once('exit', removeFetchedDirectories) }
  fetchedRoots.push(root)
  return root
}

/**
 * Removes every folder `privateFetchDirectory` created. Runs when the process exits; a folder that
 * is already gone is not an error.
 */
export function removeFetchedDirectories (): void {
  for (const root of fetchedRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
}

/**
 * Extracts the bare package name (drops any trailing version) from an npm spec.
 */
function barePackageName (spec: string): string {
  const at = spec.lastIndexOf('@')
  return at > 0 ? spec.slice(0, at) : spec
}

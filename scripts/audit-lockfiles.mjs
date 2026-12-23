/**
 * Audits every lockfile in the repository, not only the root one.
 *
 * The root `pnpm audit` covers the root workspace, and that is not everything the repository ships.
 * A starter with its own lockfile resolves independently: the root's `pnpm.overrides` do not reach
 * it, and neither did the audit. That is how a vulnerable transitive `uuid` sat in a template
 * developers scaffold from, seen by Dependabot and by nothing in CI.
 *
 * So the audit follows the lockfiles rather than the workspace. Every one found is audited, and the
 * first advisory at or above the level fails the run.
 *
 * The level is `moderate`, not `high`, for a measured reason: the `uuid` advisory that reached a
 * published starter is classified **moderate**, so a gate at `high` would never have stopped it
 * wherever it ran. The repository is clean at `low`, so the stricter line costs nothing today and
 * catches the class that got through.
 *
 * An advisory that cannot be fixed yet is listed in `ACCEPTED`, below, with the reason, and not in
 * the manifest of the lockfile it concerns: a starter is copied into the projects it scaffolds, and a
 * suppression written in its `package.json` would be copied with it, silencing the audit of people
 * who never agreed to it. An acceptance that is no longer needed fails the run, so that it cannot
 * outlive the thing it waits for.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const level = process.argv[2] ?? 'moderate'
const skipped = new Set(['node_modules', '.git', '.claude', 'dist', 'coverage', '.stone'])
const rank = { low: 1, moderate: 2, high: 3, critical: 4 }

/**
 * Advisories a lockfile is allowed to carry for now, by lockfile directory, then by GHSA id.
 *
 * Each entry names what it waits for. Remove it the day that happens: the run fails when an accepted
 * advisory is no longer found, which is how it tells you.
 */
const ACCEPTED = {
  '.': {
    // TypeDoc 0.28, the latest release, matches its entry points with minimatch 10 and calls
    // `matchOne`, which minimatch 11 removed: raising minimatch breaks `build-api` on the website,
    // which tried it. The patterns it matches are the repository's own. Retire these when TypeDoc
    // ships a release that works with minimatch 11.
    'GHSA-g3hv-75wg-m249': 'minimatch 10 inside typedoc 0.28, which needs matchOne, removed in minimatch 11',
    'GHSA-c859-jr93-m5j4': 'minimatch 10 inside typedoc 0.28, which needs matchOne, removed in minimatch 11'
  },
  'stone-js-starters/monorepo-declarative': {
    // These come from the Expo command line, a development tool that reads the application's own
    // configuration, and none has a release inside the Expo SDK the starter targets. Retire them
    // when the SDK moves to a version that no longer depends on them.
    'GHSA-mrhx-c7xc-m3w5': 'zod 3 inside @expo/cli, which has no fixed release in Expo SDK 57',
    'GHSA-rwwr-mcmf-whxp': 'plist 3 inside @expo/config-plugins (simple-plist), which has no fixed release in Expo SDK 57',
    'GHSA-g3hv-75wg-m249': 'minimatch 10 inside @expo/fingerprint, whose latest release still depends on ^10',
    'GHSA-c859-jr93-m5j4': 'minimatch 10 inside @expo/fingerprint, whose latest release still depends on ^10'
  }
}

/** Every directory holding a `pnpm-lock.yaml`, the root included. */
function lockfileDirs (dir = root, found = []) {
  if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml'))) { found.push(dir) }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || skipped.has(entry.name)) { continue }
    lockfileDirs(path.join(dir, entry.name), found)
  }

  return found
}

/** What one lockfile's audit says, as advisories, or the reason it could not be read. */
function auditOf (dir) {
  const result = spawnSync('pnpm', ['audit', '--json'], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32'
  })

  // A tool that cannot run is not a clean audit. Saying which one, and why, is the difference between
  // a guard and the appearance of one.
  if (result.error !== undefined && result.error !== null) {
    return { error: `could not run pnpm audit: ${result.error.message}` }
  }

  try {
    return { advisories: Object.values(JSON.parse(result.stdout).advisories ?? {}) }
  } catch {
    return { error: `pnpm audit did not answer with a report: ${String(result.stderr ?? '').trim().slice(0, 300)}` }
  }
}

const dirs = lockfileDirs()
const failed = []

console.log(`audit-lockfiles: ${dirs.length} lockfile(s), level ${level}`)

for (const dir of dirs) {
  const where = path.relative(root, dir) || '.'
  const { advisories, error } = auditOf(dir)

  if (error !== undefined) {
    console.error(`  ✖ ${where}: ${error}`)
    failed.push(where)
    continue
  }

  const accepted = ACCEPTED[where] ?? {}
  const found = new Set(advisories.map((advisory) => advisory.github_advisory_id))
  const stale = Object.keys(accepted).filter((id) => !found.has(id))
  const open = advisories.filter((advisory) =>
    rank[advisory.severity] >= rank[level] && accepted[advisory.github_advisory_id] === undefined)

  if (open.length === 0 && stale.length === 0) {
    const waived = advisories.filter((advisory) => accepted[advisory.github_advisory_id] !== undefined).length
    console.log(`  ✔ ${where}${waived > 0 ? ` (${waived} accepted, see ACCEPTED)` : ''}`)
    continue
  }

  console.error(`  ✖ ${where}`)
  for (const advisory of open) {
    const via = advisory.findings?.[0]?.paths?.[0] ?? ''
    console.error(`    ${advisory.severity.padEnd(9)} ${advisory.module_name} ${advisory.vulnerable_versions} -> ${advisory.patched_versions}  ${advisory.github_advisory_id}\n              ${advisory.title}\n              via ${via}`)
  }
  for (const id of stale) {
    console.error(`    ${id} is accepted for ${where} but no longer found: delete it from ACCEPTED (${accepted[id]}).`)
  }
  failed.push(where)
}

if (failed.length > 0) {
  console.error(
    `\naudit-lockfiles: advisories at or above "${level}", or accepted ones that are gone, in ${failed.join(', ')}.\n` +
    'Raise the dependency, or pin a patched version through `pnpm.overrides` in that lockfile\'s own ' +
    'package.json: a nested lockfile does not inherit the root\'s overrides.'
  )
  process.exit(1)
}

console.log('audit-lockfiles: no advisories.')

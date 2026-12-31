/**
 * `sync-external-versions.mjs`, run on a copy of the real tree.
 *
 * The script is only as good as the list of manifests it visits: it looked one level under the two
 * starter collections, so `monorepo-declarative` (its apps and its domain sit one level deeper) and the
 * ten `agent-bench` tasks kept `^0.8.20` while everything else moved. A copy of the tree is the one
 * place that shows it, because the question is "what did it leave behind", and the answer is in the
 * files, not in a mock of the directory walk.
 *
 * Run it with `pnpm run test:scripts`.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, describe, it } from 'node:test'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = '9.9.9'
const SKIPPED = new Set(['node_modules', 'dist', '.stone', '.git', 'coverage'])
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']

/** Every `package.json` under a directory, however deep, outside the folders nobody edits. */
function manifests (dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (SKIPPED.has(name)) return []
    if (statSync(path).isDirectory()) return manifests(path)
    return name === 'package.json' ? [path] : []
  })
}

/** The concrete `@stone-js/*` ranges of a manifest that are not `^VERSION`: what the script should have moved. */
function stale (file) {
  const pkg = JSON.parse(readFileSync(file, 'utf-8'))

  return SECTIONS.flatMap((section) => Object.entries(pkg[section] ?? {})
    .filter(([name, range]) => name.startsWith('@stone-js/') && /^[\^~]?\d/.test(range) && range !== `^${VERSION}`)
    .map(([name, range]) => `${name}@${range} (${section})`))
}

describe('sync-external-versions', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'sync-versions-'))
  after(() => rmSync(sandbox, { recursive: true, force: true }))

  // The three places the script reads, copied as they are in this checkout, plus the script itself and
  // the core manifest it takes the version from (set to a version nothing else uses).
  const copy = (path) => cpSync(join(ROOT, path), join(sandbox, path), {
    recursive: true,
    filter: (source) => !SKIPPED.has(basename(source))
  })

  mkdirSync(join(sandbox, 'scripts'), { recursive: true })
  mkdirSync(join(sandbox, 'stone-js-core'), { recursive: true })
  copy('scripts/sync-external-versions.mjs')
  copy('stone-js-starters')
  copy('stone-js-blog-starters')
  copy('stone-js-lab/agent-bench')
  writeFileSync(join(sandbox, 'stone-js-core', 'package.json'), JSON.stringify({ name: '@stone-js/core', version: VERSION }))

  const before = [...manifests(join(sandbox, 'stone-js-starters')), ...manifests(join(sandbox, 'stone-js-blog-starters')), ...manifests(join(sandbox, 'stone-js-lab'))]
    .filter((file) => stale(file).length > 0)
    .map((file) => relative(sandbox, file))

  const run = spawnSync(process.execPath, [join(sandbox, 'scripts', 'sync-external-versions.mjs')], { encoding: 'utf-8' })

  it('runs', () => {
    assert.equal(run.status, 0, run.stderr)
  })

  it('has something to move in the copy, so the checks below mean something', () => {
    assert.ok(before.length > 0, 'every manifest of the copy is already aligned')
  })

  it('leaves no @stone-js/* range of a starter, a blog starter or an agent-bench task behind', () => {
    const left = [...manifests(join(sandbox, 'stone-js-starters')), ...manifests(join(sandbox, 'stone-js-blog-starters')), ...manifests(join(sandbox, 'stone-js-lab'))]
      .filter((file) => !['stone-js-starters', 'stone-js-blog-starters'].includes(relative(sandbox, dirname(file))))
      .filter((file) => stale(file).length > 0)
      .map((file) => relative(sandbox, file))

    assert.deepEqual(left, [])
  })

  it('reaches the monorepo starter and the agent-bench tasks, which sit deeper than the starters', () => {
    const moved = (path) => JSON.parse(readFileSync(join(sandbox, path), 'utf-8'))
    const pinned = (pkg) => SECTIONS.flatMap((section) => Object.entries(pkg[section] ?? {})).filter(([name]) => name.startsWith('@stone-js/'))

    for (const path of [
      'stone-js-starters/monorepo-declarative/apps/web/package.json',
      'stone-js-starters/monorepo-declarative/apps/mobile/package.json',
      'stone-js-starters/monorepo-declarative/packages/domain/package.json',
      'stone-js-lab/agent-bench/tasks/01-hello/start/package.json'
    ]) {
      const ranges = pinned(moved(path))

      assert.ok(ranges.length > 0, `${path} has no @stone-js dependency`)
      assert.deepEqual([...new Set(ranges.map(([, range]) => range))], [`^${VERSION}`], path)
    }
  })

  it('leaves the manifests of the collections themselves alone: changesets owns their versions', () => {
    for (const collection of ['stone-js-starters', 'stone-js-blog-starters']) {
      const original = readFileSync(join(ROOT, collection, 'package.json'), 'utf-8')
      const synced = readFileSync(join(sandbox, collection, 'package.json'), 'utf-8')

      assert.equal(synced, original, collection)
    }
  })
})

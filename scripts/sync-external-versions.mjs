#!/usr/bin/env node
/**
 * Keep the version-pinned `@stone-js/*` dependencies of the NON auto-versioned packages aligned
 * with the monorepo's current version.
 *
 * Workspace packages (core, router, adapters, cli, the `@stone-js/starters` and
 * `@stone-js/blog-starters` collections, ...) reference each other with `workspace:*` and are
 * versioned/published together by changesets, so they never drift. But the template files SHIPPED
 * inside the two collections, plus the docs site, are not workspace packages: they pin concrete
 * ranges like `^0.8.0` and go stale every release. That covers every starter (including the apps of
 * the monorepo starter) and the manifests of the agent benchmark tasks. This script rewrites every concrete `@stone-js/*`
 * range in them to `^<monorepo version>`, so a fresh app scaffolded from a starter always installs
 * the version that was just published.
 *
 * `workspace:*` deps (e.g. the lab apps) are left untouched: pnpm already links them to the local
 * packages, so they are always current by construction.
 *
 * It runs after `changeset version` (`pnpm run version-packages`), or on demand: `pnpm run sync:versions`.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** The version every external package should pin, read from the core package (the release anchor). */
function targetVersion () {
  const core = JSON.parse(readFileSync(join(ROOT, 'stone-js-core', 'package.json'), 'utf-8'))
  return core.version
}

/** Folders that hold installed or generated files, never a manifest anybody maintains. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'docs', 'coverage', '.stone', '.git'])

/**
 * Every `package.json` under `dir`, however deep.
 *
 * Depth matters: `monorepo-declarative` is a workspace whose apps and domain sit one level below the
 * starter, and every `agent-bench` task has its manifest under `tasks/<id>/start`. A walk that stops
 * after one level silently leaves those on the previous version.
 */
function manifestsUnder (dir, { includeRoot }) {
  if (!existsSync(dir)) { return [] }
  const files = includeRoot && existsSync(join(dir, 'package.json')) ? [join(dir, 'package.json')] : []
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRECTORIES.has(name) || !statSync(join(dir, name)).isDirectory()) { continue }
    files.push(...manifestsUnder(join(dir, name), { includeRoot: true }))
  }
  return files
}

/** package.json files whose `@stone-js/*` ranges changesets does not maintain. */
function externalManifests () {
  const files = [
    // The `@stone-js/starters` and `@stone-js/blog-starters` collections are workspace packages
    // (changesets owns their versions); only the templates they SHIP pin concrete ranges, so sync
    // everything below them and skip the collection roots.
    ...manifestsUnder(join(ROOT, 'stone-js-starters'), { includeRoot: false }),
    ...manifestsUnder(join(ROOT, 'stone-js-blog-starters'), { includeRoot: false }),
    // The agent benchmark scaffolds each task from a project that pins the framework the same way.
    ...manifestsUnder(join(ROOT, 'stone-js-lab', 'agent-bench'), { includeRoot: false })
  ]
  const docs = join(ROOT, 'stone-js-docs', 'package.json')
  if (existsSync(docs)) { files.push(docs) }
  return files
}

/** Rewrite every concrete `@stone-js/*` range in one manifest to `^<version>`. Returns the count. */
function syncManifest (file, version) {
  const pkg = JSON.parse(readFileSync(file, 'utf-8'))
  const range = `^${version}`
  let changed = 0

  for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    const deps = pkg[section]
    if (deps === undefined || deps === null) { continue }
    for (const [name, current] of Object.entries(deps)) {
      // Only our packages, and only concrete ranges: never touch `workspace:*`, `link:`, `file:`, etc.
      if (!name.startsWith('@stone-js/')) { continue }
      if (typeof current !== 'string' || !/^[\^~]?\d/.test(current)) { continue }
      if (current !== range) { deps[name] = range; changed++ }
    }
  }

  if (changed > 0) {
    writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
  }
  return changed
}

function main () {
  const version = targetVersion()
  let total = 0
  let touched = 0

  for (const file of externalManifests()) {
    const changed = syncManifest(file, version)
    if (changed > 0) {
      touched++
      total += changed
      console.log(`  ${file.replace(ROOT + '/', '')}: ${changed} dependency(ies) -> ^${version}`)
    }
  }

  console.log(total > 0
    ? `sync-external-versions: aligned ${total} dependency(ies) across ${touched} package(s) to ^${version}.`
    : `sync-external-versions: everything already pinned to ^${version}.`)
}

main()

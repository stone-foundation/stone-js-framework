#!/usr/bin/env node
/**
 * Ship a starter's `.gitignore` through `npm pack`, which never includes one.
 *
 * npm drops every `.gitignore` from a tarball, wherever it sits, so a project scaffolded from the
 * published starters had none and the first `git add .` committed `node_modules`. The starters keep
 * their real `.gitignore` in the repository, where git needs it. Around a pack:
 *
 *   `prepack`  copies each starter's `.gitignore` next to it as `_gitignore`, a name npm keeps;
 *   `postpack` removes those copies.
 *
 * `materializeStarter` (in `@stone-js/cli`) renames `_gitignore` back to `.gitignore` when it
 * scaffolds, and writes a safe default when a starter has neither.
 *
 * The copies are for the pack and nothing else, and the working tree never keeps them:
 * `postpack` removes them, `prepack` clears any a failed pack left behind before it makes new
 * ones, and the repository's own `.gitignore` lists `_gitignore`, so even a pack that dies half way
 * leaves nothing for git to report. The starters are found through the package's `files` field, so
 * only what the package publishes is touched, and a `.gitignore` is never modified.
 *
 * Run from the package directory, as an npm lifecycle script does:
 *
 *   node ../scripts/stage-starter-gitignore.mjs stage
 *   node ../scripts/stage-starter-gitignore.mjs unstage
 */
import { join } from 'node:path'
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'

const STAGED = '_gitignore'
const REAL = '.gitignore'

/**
 * Every directory a package publishes, from its `files` field.
 *
 * @param {string} root - The package directory.
 * @returns {string[]} The published directories that exist.
 */
function publishedDirectories (root) {
  const { files = [] } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'))

  return files
    .map((entry) => join(root, entry))
    .filter((path) => existsSync(path) && statSync(path).isDirectory())
}

/**
 * Every directory under `dir`, itself included, `node_modules` and `.git` excluded.
 *
 * @param {string} dir - The directory to walk.
 * @returns {string[]} The directories.
 */
function walk (dir) {
  return [
    dir,
    ...readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git')
      .flatMap((entry) => walk(join(dir, entry.name)))
  ]
}

/**
 * Remove every staged copy under the published directories.
 *
 * @param {string[]} roots - The published directories.
 * @returns {number} How many copies were removed.
 */
function unstage (roots) {
  let removed = 0

  for (const dir of roots.flatMap(walk)) {
    const staged = join(dir, STAGED)
    if (existsSync(staged)) {
      rmSync(staged, { force: true })
      removed++
    }
  }

  return removed
}

/**
 * Copy every `.gitignore` under the published directories to `_gitignore`.
 *
 * @param {string[]} roots - The published directories.
 * @returns {number} How many copies were made.
 */
function stage (roots) {
  unstage(roots)
  let staged = 0

  for (const dir of roots.flatMap(walk)) {
    if (existsSync(join(dir, REAL))) {
      copyFileSync(join(dir, REAL), join(dir, STAGED))
      staged++
    }
  }

  return staged
}

const action = process.argv[2]

if (action !== 'stage' && action !== 'unstage') {
  console.error('Usage: stage-starter-gitignore.mjs <stage|unstage>')
  process.exit(1)
}

const roots = publishedDirectories(process.cwd())
const count = action === 'stage' ? stage(roots) : unstage(roots)

console.log(action === 'stage'
  ? `Staged ${count} .gitignore as ${STAGED} for the tarball.`
  : `Removed ${count} staged ${STAGED}.`)

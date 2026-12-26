#!/usr/bin/env node
/**
 * Copy the Stone.js Agent Skills that ship with the installed `@stone-js/mcp-dev` into your agent's
 * skills directory.
 *
 *   npm run agent:setup                      # `stone mcp --init`, then this script
 *   node scripts/install-skills.mjs          # skills only, into .claude/skills
 *   node scripts/install-skills.mjs --dir .cursor/skills
 *
 * It copies every `stone-js*` folder of the package, whatever the installed version contains, so
 * the skills always match the framework version in your `node_modules`. A folder of the same name
 * is replaced by the package's copy: re-run it after upgrading `@stone-js/mcp-dev`, and keep your
 * own skills under a name that does not start with `stone-js`.
 */
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const SPEC_SKILLS = ['stone-js-spec-writing', 'stone-js-spec-driven', 'stone-js-review']

/** Find the root folder of the installed package (its `exports` do not expose `package.json`). */
function packageRoot (name) {
  const require = createRequire(join(process.cwd(), 'noop.js'))
  let directory = dirname(require.resolve(name))
  for (;;) {
    const manifest = join(directory, 'package.json')
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === name) return directory
    const parent = dirname(directory)
    if (parent === directory) throw new Error(`Cannot find the root of ${name}`)
    directory = parent
  }
}

function main () {
  const args = process.argv.slice(2)
  const dirIndex = args.indexOf('--dir')
  const target = resolve(dirIndex >= 0 ? args[dirIndex + 1] ?? '' : '.claude/skills')

  if (dirIndex >= 0 && args[dirIndex + 1] === undefined) {
    console.error('install-skills: --dir needs a path, for example --dir .cursor/skills')
    process.exit(2)
  }

  let root
  try {
    root = packageRoot('@stone-js/mcp-dev')
  } catch {
    console.error('install-skills: @stone-js/mcp-dev is not installed. Run `npm install` first.')
    process.exit(1)
  }

  const source = join(root, 'skills')
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  const skills = existsSync(source)
    ? readdirSync(source, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('stone-js') && existsSync(join(source, entry.name, 'SKILL.md')))
      .map((entry) => entry.name)
      .sort()
    : []

  if (skills.length === 0) {
    console.error(`install-skills: @stone-js/mcp-dev ${version} ships no skills folder to copy.`)
    process.exit(1)
  }

  mkdirSync(target, { recursive: true })
  for (const name of skills) {
    const destination = join(target, name)
    const replaced = existsSync(destination)
    rmSync(destination, { recursive: true, force: true })
    cpSync(join(source, name), destination, { recursive: true })
    console.log(`${replaced ? 'updated' : 'added  '} ${relative(process.cwd(), destination)}`)
  }
  console.log(`\n${skills.length} skill(s) from @stone-js/mcp-dev ${version} are in ${relative(process.cwd(), target) || '.'}.`)

  const missing = SPEC_SKILLS.filter((name) => !skills.includes(name))
  if (missing.length > 0) {
    console.log(`Not in this version of @stone-js/mcp-dev yet: ${missing.join(', ')}. AGENTS.md carries the same rules until they ship.`)
  }
}

main()

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Checks the direction of the dependencies between the folders of `app/` (see ARCHITECTURE.md): a folder imports only from
 * the folders listed for it below, so a pure component cannot reach for a hook, a service cannot draw a view, and a shape
 * has one home (`contracts`).
 *
 * Also checks that shapes live in `contracts`: a configuration class and a service declare no exported type, they import
 * the one that describes what they publish or answer.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'app')

/** What each folder of `app/` may import from (itself always included). */
const ALLOWED = {
  contracts: [],
  lib: ['contracts'],
  components: ['lib', 'contracts'],
  data: ['lib', 'contracts'],
  hooks: ['lib', 'contracts', 'data', 'services'],
  config: ['lib', 'contracts', 'data'],
  services: ['lib', 'contracts', 'data', 'config'],
  views: ['components', 'hooks', 'services', 'data', 'lib', 'contracts', 'config'],
  layouts: ['views', 'components', 'hooks', 'services', 'data', 'lib', 'contracts', 'config'],
  pages: ['views', 'components', 'hooks', 'services', 'data', 'lib', 'contracts', 'config']
}

/** Folders whose modules declare no exported type of their own. */
const NO_OWN_SHAPES = ['config', 'services']

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const full = join(dir, name)
  return statSync(full).isDirectory() ? files(full) : /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [full] : []
})

const problems = []
let count = 0
for (const file of files(app)) {
  const folder = relative(app, file).split(sep)[0]
  if (!(folder in ALLOWED)) continue
  count++
  const text = readFileSync(file, 'utf8')
  for (const [, spec] of text.matchAll(/(?:from|import\()\s*'(\.[^']*)'/g)) {
    const target = relative(app, normalize(join(dirname(file), spec))).split(sep)[0]
    if (target in ALLOWED && target !== folder && !ALLOWED[folder].includes(target)) {
      problems.push(`${relative(root, file)}: imports ${spec} (${folder} must not depend on ${target})`)
    }
  }
  if (NO_OWN_SHAPES.includes(folder)) {
    for (const [, name] of text.matchAll(/^export (?:interface|type) (\w+)/gm)) {
      problems.push(`${relative(root, file)}: exports the type ${name}, shapes belong in app/contracts`)
    }
  }
}

if (problems.length > 0) {
  console.error(`check-layers: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`check-layers: ${count} files, every import goes the right way, shapes are in contracts`)

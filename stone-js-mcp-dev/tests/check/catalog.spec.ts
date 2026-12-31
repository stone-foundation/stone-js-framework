import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { KNOWN_NESTED_KEYS, KNOWN_ROUTE_OPTIONS, KNOWN_STONE_KEYS, MODULE_ACTIVATIONS } from '../../src/check/catalog'

/**
 * The catalog is a list of what other packages read and declare, so it is held to those packages'
 * own sources: a key, a decorator or a blueprint that a package gains or loses fails here, instead of
 * making `stone check` call a real setting a typo, or point at a decorator that does not exist.
 */

const monorepo = new URL('../../../', import.meta.url).pathname

/** The `src` folder of every package of the monorepo, except this one, by npm name. */
const packages = readdirSync(monorepo)
  .filter((name) => name.startsWith('stone-js') && name !== 'stone-js-mcp-dev')
  .flatMap((name) => {
    try {
      const manifest = JSON.parse(readFileSync(join(monorepo, name, 'package.json'), 'utf-8')) as { name: string }
      return statSync(join(monorepo, name, 'src')).isDirectory() ? [{ name: manifest.name, src: join(monorepo, name, 'src') }] : []
    } catch {
      return []
    }
  })

const sourcesOf = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  return entry.isDirectory() ? sourcesOf(path) : /\.(?:ts|tsx)$/.test(entry.name) ? [path] : []
})

const textOf = (name: string): string => {
  const found = packages.find((pkg) => pkg.name === name)
  if (found === undefined) { throw new Error(`${name} is not in this monorepo`) }
  return sourcesOf(found.src).map((file) => readFileSync(file, 'utf-8')).join('\n')
}

describe('the keys the catalog knows', () => {
  it('lists every `stone.<namespace>` that a package of this monorepo reads or writes on a blueprint', () => {
    // Only what is read or written on a blueprint or a config store. The same prefix also names
    // things that are not blueprint keys (the `stone.cliPlugin` field of a package.json, a metric,
    // an event source), and those are rightly not in the catalog.
    const onABlueprint = /\.(?:get|set|add|is|has|merge)\w*(?:<[^()]*>)?\(\s*['"`]stone\.([A-Za-z][A-Za-z0-9_]*)/g
    const used = new Map<string, string>()

    for (const pkg of packages) {
      for (const file of sourcesOf(pkg.src)) {
        for (const [, namespace] of readFileSync(file, 'utf-8').matchAll(onABlueprint)) {
          if (!used.has(namespace)) { used.set(namespace, `${pkg.name}: ${file.slice(monorepo.length)}`) }
        }
      }
    }

    const missing = [...used].filter(([namespace]) => !KNOWN_STONE_KEYS.includes(namespace))

    expect(missing).toEqual([])
    expect(used.size).toBeGreaterThan(20)
  })

  it('has no key twice, and keeps the list sorted so that a new one has an obvious place', () => {
    expect(new Set(KNOWN_STONE_KEYS).size).toBe(KNOWN_STONE_KEYS.length)
    expect([...KNOWN_STONE_KEYS]).toEqual([...KNOWN_STONE_KEYS].sort((a, b) => a.localeCompare(b)))
  })

  it('lists the second-level keys the core and the router read, as the router and the kernel read them', () => {
    const core = textOf('@stone-js/core')
    const router = textOf('@stone-js/router')

    for (const key of KNOWN_NESTED_KEYS.kernel) { expect(core).toContain(key) }
    for (const key of KNOWN_NESTED_KEYS.logger) { expect(core).toContain(key) }
    for (const key of KNOWN_NESTED_KEYS.router) { expect(router).toContain(key) }
  })

  it('lists the options a route carries that the modules read', () => {
    for (const option of ['validation', 'resource', 'auth', 'authz', 'rateLimit', 'openapi', 'mcp']) {
      expect(KNOWN_ROUTE_OPTIONS).toContain(option)
    }
    expect(new Set(KNOWN_ROUTE_OPTIONS).size).toBe(KNOWN_ROUTE_OPTIONS.length)
  })
})

describe('the modules the catalog says an application turns on', () => {
  it.each(MODULE_ACTIVATIONS.map((module) => [module.package, module]))('%s is a package of this monorepo with the decorator and the blueprint the catalog names', (_name, module) => {
    const source = textOf(module.package)
    const decorator = module.decorator.replace(/^@/, '').replace(/\(.*$/, '')

    expect(source).toMatch(new RegExp(`export (?:const|function) ${decorator}\\b`))
    expect(source).toMatch(new RegExp(`export (?:const|function) ${module.blueprint}\\b`))
  })

  it.each(MODULE_ACTIVATIONS.map((module) => [module.package, module]))('%s leaves the mark the catalog looks for', (_name, module) => {
    const source = textOf(module.package)

    if ('namespace' in module.leaves) {
      const { namespace } = module.leaves
      expect(source).toMatch(new RegExp(`['"\`]stone\\.${namespace}\\b|stone: \\{[^}]*\\b${namespace}:`))
      expect(KNOWN_STONE_KEYS).toContain(namespace)
    } else {
      expect(source).toContain(`'${module.leaves.platform}'`)
    }
  })

  it('points every module at a page of the documentation', () => {
    for (const module of MODULE_ACTIVATIONS) { expect(module.docs).toMatch(/^\/docs\/(?:adapters|extensions)\/[a-z0-9-]+$/) }
    expect(new Set(MODULE_ACTIVATIONS.map((module) => module.package)).size).toBe(MODULE_ACTIVATIONS.length)
  })
})

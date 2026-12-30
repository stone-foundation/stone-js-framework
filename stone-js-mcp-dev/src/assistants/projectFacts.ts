import { knowledgeBase } from '../knowledge'
import { byName } from './skills'
import { ProjectFacts } from './declarations'
import { basename, join, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

/** The names of the files `stone` reads its configuration from. */
const STONE_CONFIGS = ['stone.config.mjs', 'stone.config.js']

/** A JSON file, or an empty object when it is missing or unreadable. Only read, never written: `node_modules` of a monorepo may well live above the project. */
function readJson (path: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/** The entries of a `package.json` section that are strings. */
function section (manifest: Record<string, unknown>, key: string): Record<string, string> {
  const value = manifest[key]
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    : {}
}

/**
 * Read what the context file says about this project, from the project alone and without the
 * network: the name and scripts from `package.json`, the language from `tsconfig.json`, the stone
 * configuration file, and the `@stone-js/*` modules with the version installed in `node_modules`
 * (the declared range when they are not installed yet).
 *
 * @param root - The project root.
 * @returns The facts.
 */
export function readProjectFacts (root: string): ProjectFacts {
  const manifest = readJson(join(root, 'package.json'))
  const declared = { ...section(manifest, 'dependencies'), ...section(manifest, 'devDependencies') }

  const modules = Object.entries(declared)
    .filter(([name]) => name.startsWith('@stone-js/'))
    .map(([name, range]) => {
      const installed = readJson(join(root, 'node_modules', name, 'package.json')).version
      return {
        name,
        installed: typeof installed === 'string',
        version: typeof installed === 'string' ? installed : range,
        tier: knowledgeBase.modules.find((module) => module.package === name)?.tier ?? 'other'
      }
    })
    .sort((a, b) => byName(a.name, b.name))

  return {
    name: typeof manifest.name === 'string' && manifest.name.length > 0 ? manifest.name : basename(resolve(root)),
    language: existsSync(join(root, 'tsconfig.json')) ? 'TypeScript' : 'JavaScript',
    esm: manifest.type === 'module',
    stoneConfig: STONE_CONFIGS.find((file) => existsSync(join(root, file))),
    scripts: Object.entries(section(manifest, 'scripts')).filter(([, command]) => /^stone(\s|$)/.test(command)).map(([name, command]) => ({ name, command })),
    modules
  }
}

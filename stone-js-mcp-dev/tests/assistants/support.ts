import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'
import { createCheckTool } from '../../src/check/tool'
import { createIntrospectionTools } from '../../src/introspection'
import { resolveTools } from '../../src/McpDevServer'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/** The package under test: its version and its shipped skills, read the way a user's install has them. */
export const PACKAGE_ROOT: string = fileURLToPath(new URL('../..', import.meta.url))
export const PACKAGE_VERSION: string = (JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf-8')) as { version: string }).version
export const PACKAGE_SKILLS: string = join(PACKAGE_ROOT, 'skills')

/** The folders of `skills/` that hold a skill, found at run time exactly like the command does. */
export function shippedSkills (dir: string = PACKAGE_SKILLS): string[] {
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
}

const created: string[] = []

/** Remove every directory a test created. */
export function cleanup (): void {
  while (created.length > 0) { rmSync(created.pop() as string, { recursive: true, force: true }) }
}

/** A fresh temporary directory, removed by {@link cleanup}. */
export function makeTemp (prefix: string = 'stone-init-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  created.push(dir)
  return dir
}

/** Write files (relative path to content) under a directory, creating folders as needed. */
export function writeFiles (root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
}

/** What a Stone.js project looks like on disk, before anything has been installed for an assistant. */
export function projectFiles (extra: Record<string, string> = {}): Record<string, string> {
  return {
    'package.json': JSON.stringify({
      name: 'tasks-api',
      private: true,
      type: 'module',
      scripts: { dev: 'stone dev', build: 'stone build', test: 'stone test', lint: 'eslint .' },
      dependencies: {
        '@stone-js/core': '^0.8.20',
        '@stone-js/node-http-adapter': '^0.8.20',
        '@stone-js/router': '^0.8.20'
      },
      devDependencies: { '@stone-js/cli': '^0.8.20', '@stone-js/testing': '^0.8.20', '@stone-js/mcp-dev': '^0.8.20' }
    }, null, 2),
    'stone.config.mjs': "import { defineBuilderConfig } from '@stone-js/cli'\nexport default defineBuilderConfig({})\n",
    ...extra
  }
}

/** A temporary Stone.js project, with the files a project has and any extra ones. */
export function makeProject (extra: Record<string, string> = {}): string {
  const root = makeTemp()
  writeFiles(root, projectFiles(extra))
  return root
}

/** Every file under a directory (relative path to bytes as text), so two states can be compared whole. */
export function tree (root: string, dir: string = root): Record<string, string> {
  const files: Record<string, string> = {}
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) { Object.assign(files, tree(root, path)) } else { files[relative(root, path)] = readFileSync(path, 'utf-8') }
  }
  return files
}

/** The files present in `after` that are missing or different in `before`. */
export function changedFiles (before: Record<string, string>, after: Record<string, string>): string[] {
  return Object.keys(after).filter((path) => before[path] !== after[path]).sort()
}

/** The tool summaries the real registry hands the command: the built-in, introspection and check tools. */
export function realTools (extra: Array<{ name: string, description?: string, handler: () => unknown }> = []): Array<{ name: string, description: string }> {
  const blueprint = { get: (_key: string, fallback?: unknown) => fallback }
  return resolveTools({ tools: [...createIntrospectionTools(blueprint as never), createCheckTool(), ...extra] }).map(({ name, description }) => ({ name, description: description ?? '' }))
}

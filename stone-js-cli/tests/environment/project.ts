import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url))

/** The real CLI entry point, the one `npx stone` runs. It loads the built `dist/`. */
const CLI = resolve(here, '../../bin/stone.mjs')

/** What the CLI entry point loads, and so what has to be built before these tests can run. */
const CLI_DIST = resolve(here, '../../dist/index.js')

/** The packages a project resolves `@stone-js/*` from: the CLI's own dependencies. */
const NODE_MODULES = resolve(here, '../../node_modules')

/** What the probe application prints once it runs. */
const PROBE = /STONE_ENV=(\S+)/

/**
 * The smallest application that can say which environment it booted in.
 *
 * It is a real Stone.js application: a main event handler, and an adapter whose only job is to print
 * the `stone.env` the blueprint resolved. It is built by the real CLI and run by Node, so what it
 * prints is what any application reading `stone.env` would see.
 */
const BASE_FILES: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'env-probe', private: true, type: 'module', dependencies: { '@stone-js/core': '*' } }),
  'app/Probe.mjs': [
    "import { defineConfig } from '@stone-js/core'",
    '',
    'export const Probe = defineConfig((blueprint) => {',
    "  blueprint.add('stone.adapters', [{",
    "    platform: 'probe',",
    '    default: true,',
    "    resolver: (bp) => ({ run: async () => { console.log('STONE_ENV=' + bp.get('stone.env')) } })",
    '  }])',
    '})',
    ''
  ].join('\n')
}

/** The application declaration most applications carry, with the framework defaults it brings. */
export const APP_DECLARATION = [
  "import { defineStoneApp } from '@stone-js/core'",
  '',
  "export const App = defineStoneApp(() => 'ok', { name: 'probe' })",
  ''
].join('\n')

/**
 * A throwaway project on disk.
 */
export interface Project {
  /** The project root: the directory the CLI runs in. */
  root: string
  /** Remove it. */
  dispose: () => void
}

/**
 * Create a real project directory: the probe application, plus the given files.
 *
 * A file given here replaces the base one of the same name. `node_modules` is a link to the CLI's own,
 * so the project resolves the very packages the CLI is built against.
 *
 * @param files - Files to add, keyed by path relative to the root.
 * @returns The project.
 */
export function createProject (files: Record<string, string>): Project {
  if (!existsSync(CLI_DIST)) {
    throw new Error('These tests run the real CLI, which loads dist/. Build the packages first: `pnpm run build:ci`.')
  }

  const root = mkdtempSync(join(tmpdir(), 'stone-env-'))

  for (const [path, content] of Object.entries({ ...BASE_FILES, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content, 'utf-8')
  }

  symlinkSync(NODE_MODULES, join(root, 'node_modules'), 'dir')

  return { root, dispose: () => { rmSync(root, { recursive: true, force: true }) } }
}

/**
 * Run `stone build`, then run the artifact it produced, and read the environment it reports.
 *
 * Two real processes, exactly what a deployment does: the CLI builds `dist/server.mjs`, and Node runs it.
 *
 * @param project - The project to build.
 * @returns The `stone.env` the built application resolved.
 */
export function envOfBuild (project: Project): string {
  const build = spawnSync(process.execPath, [CLI, 'build'], { cwd: project.root, encoding: 'utf-8' })

  if (build.status !== 0) { throw new Error(`stone build failed:\n${build.stdout}\n${build.stderr}`) }

  const run = spawnSync(process.execPath, ['dist/server.mjs'], { cwd: project.root, encoding: 'utf-8' })
  const value = PROBE.exec(run.stdout)?.[1]

  if (value === undefined) { throw new Error(`The built application did not report its environment:\n${run.stdout}\n${run.stderr}`) }

  return value
}

/**
 * Run `stone dev`, and read the environment the application it launches reports.
 *
 * The dev server never ends on its own, so the CLI is started in its own process group, listened to
 * until the application speaks, then the group is taken down: the CLI and the application it
 * supervises, and nothing else.
 *
 * @param project - The project to serve.
 * @param command - What to type after `stone`: `dev` or its alias `serve`.
 * @returns The `stone.env` the application resolved under the dev server.
 */
export async function envOfDev (project: Project, command: string = 'dev'): Promise<string> {
  const child = spawn(process.execPath, [CLI, command], {
    cwd: project.root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let output = ''

  try {
    return await new Promise<string>((resolvePromise, reject) => {
      const timer = setTimeout(() => { reject(new Error(`stone ${command} never reported an environment:\n${output}`)) }, 45_000)
      const listen = (chunk: Buffer): void => {
        output += chunk.toString()
        const value = PROBE.exec(output)?.[1]
        if (value !== undefined) { clearTimeout(timer); resolvePromise(value) }
      }

      child.stdout.on('data', listen)
      child.stderr.on('data', listen)
      child.on('exit', () => { clearTimeout(timer); reject(new Error(`stone ${command} exited before the application reported:\n${output}`)) })
    })
  } finally {
    // Only the group this function started: a negative pid addresses the group, and the CLI is its leader.
    try { process.kill(-(child.pid as number), 'SIGTERM') } catch { /* already gone */ }
  }
}

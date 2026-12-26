import { EventEmitter } from 'node:events'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { TestCommand, GENERATED_CONFIG } from '../../src/commands/TestCommand'

/**
 * Which decorator answer `stone test` writes into the runner config, against a real project on disk.
 *
 * Vite 8 transpiles with Oxc, which ignores the `esbuild` option the config used to carry and has no
 * 2023-11 transform, so on Vite 8 the option alone leaves every decorated class failing to boot. The
 * answer that works on every Vite is a plugin, published by `@stone-js/testing`; the command uses it
 * when the project has it, and keeps the esbuild option when it does not.
 *
 * Nothing here is a stub of the framework: the project's `@stone-js/testing` is a link to the real
 * package (what a package manager makes), and the generated config is imported and read as the runner
 * would read it, which is what catches a config that names something its imports do not provide.
 */

const project = { root: '' }

vi.mock('cross-spawn', () => ({
  default: () => {
    const child: any = new EventEmitter()
    queueMicrotask(() => child.emit('close', 0))
    return child
  }
}))
vi.mock('../../src/utils', async (mod) => ({
  ...(await mod<any>()),
  getEnvVariables: vi.fn(),
  isReactApp: () => false,
  setupProcessSignalHandlers: vi.fn()
}))
vi.mock('@stone-js/filesystem', async (mod) => ({
  ...(await mod<any>()),
  basePath: (p = '') => join(project.root, p),
  buildPath: (p = '') => join(project.root, '.stone', p)
}))

const context: any = {
  blueprint: { get: (key: string, fallback: any) => (key === 'stone.builder.test' ? {} : fallback) },
  commandOutput: { info: () => {}, error: () => {} }
}

const event: any = { get: (_key: string, fallback?: unknown) => fallback }

/** The package directory of a framework package in this repository, as a package manager would link it. */
const workspacePackage = (name: string): string => resolve(__dirname, '../../..', name)

/** A project with `vitest` installed, the one thing `stone test` needs besides the config. */
const makeProject = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'stone-test-command-'))
  mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true })
  writeFileSync(join(root, 'node_modules', '.bin', 'vitest'), '')
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }))
  symlinkSync(resolve(__dirname, '../../node_modules/vitest'), join(root, 'node_modules', 'vitest'))
  return root
}

/**
 * Runs the command, then loads the config it generated the way the runner does: as an ES module, in
 * Node, from the project. A child process, because that is the one place module resolution is the
 * runner's and not this test's.
 */
const generate = async (): Promise<{ source: string, config: { plugins?: string[], esbuild?: unknown } }> => {
  await new TestCommand(context).handle(event)

  const file = join(project.root, '.stone', GENERATED_CONFIG)
  const script = `
    const { default: config } = await import(${JSON.stringify(pathToFileURL(file).href)})
    console.log(JSON.stringify({ plugins: config.plugins?.map((plugin) => plugin.name), esbuild: config.esbuild }))
  `

  return {
    source: readFileSync(file, 'utf-8'),
    config: JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: project.root, encoding: 'utf-8' }))
  }
}

describe('the decorator answer `stone test` writes into the runner config', () => {
  beforeEach(() => { project.root = makeProject() })
  afterEach(() => rmSync(project.root, { recursive: true, force: true }))

  it('is the plugin, which works on every Vite, when the project has @stone-js/testing', async () => {
    mkdirSync(join(project.root, 'node_modules', '@stone-js'), { recursive: true })
    symlinkSync(workspacePackage('stone-js-testing'), join(project.root, 'node_modules', '@stone-js', 'testing'))

    const { config } = await generate()

    expect(config.plugins).toEqual(['stone:decorators'])
    // Vite 8 warns that an esbuild option next to its own options "will be ignored", on every run.
    // With the plugin there is nothing for esbuild to be told.
    expect(config.esbuild).toBeUndefined()
  })

  it('is the esbuild option, which Vite 6 and 7 read, when the project has no @stone-js/testing', async () => {
    const { config } = await generate()

    expect(config.plugins).toBeUndefined()
    expect(config.esbuild).toEqual({
      tsconfigRaw: { compilerOptions: { experimentalDecorators: false, useDefineForClassFields: true } }
    })
  })

  it('falls back to the esbuild option when the project keeps an @stone-js/testing that predates the plugin', async () => {
    // A project can upgrade the CLI and not the testing package. A config calling a function that
    // package does not export would stop `stone test` on every Vite, including the ones that never
    // needed the plugin, so the config asks for the export and keeps what worked before.
    const older = join(project.root, 'node_modules', '@stone-js', 'testing')
    mkdirSync(join(older, 'dist'), { recursive: true })
    writeFileSync(join(older, 'package.json'), JSON.stringify({
      name: '@stone-js/testing', version: '0.8.20', type: 'module', exports: { './vitest': './dist/vitest.js' }
    }))
    writeFileSync(join(older, 'dist', 'vitest.js'), 'export const decoratorSemantics = {}\n')

    const { config } = await generate()

    expect(config.plugins).toBeUndefined()
    expect(config.esbuild).toBeDefined()
  })
})

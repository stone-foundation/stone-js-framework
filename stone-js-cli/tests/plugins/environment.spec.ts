import { tmpdir } from 'node:os'
import { Config } from '@stone-js/config'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ConsoleContext } from '../../src/declarations'
import { serveCommandOptions } from '../../src/commands/ServeCommand'
import { previewCommandOptions } from '../../src/commands/PreviewCommand'
import { defineConfig, defineStoneApp, stoneApp } from '@stone-js/core'
import { RunStonePluginsPrepareMiddleware } from '../../src/plugins/RunStonePluginsMiddleware'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

// `.stone` is redirected to a throwaway directory. Everything else is real: the file system, the
// blueprint store, and the framework that runs the module the CLI generates.
const here = dirname(fileURLToPath(import.meta.url))
const state = vi.hoisted(() => ({ root: '' }))

/** Where the CLI writes the module, relative to `.stone`. */
const ENVIRONMENT_MODULE = 'plugins/stone-environment.mjs'

vi.mock('@stone-js/filesystem', async (importOriginal) => ({
  ...await importOriginal<typeof import('@stone-js/filesystem')>(),
  buildPath: (...paths: string[]) => join(state.root, '.stone', ...paths)
}))

/**
 * Boot a real application, with the generated module among its modules, and read `stone.env`.
 *
 * The generated module is imported by Node from the file the CLI wrote, so it resolves
 * `@stone-js/core` the way a built application does. `before` modules are declared ahead of it in the
 * list, to prove that the priority decides who runs first and the position in the list does not.
 *
 * @param declaration - What `defineStoneApp` receives besides the handler.
 * @param before - Modules declared before the generated one.
 */
const bootEnvironment = async (declaration: Record<string, unknown>, before: unknown[] = []): Promise<unknown> => {
  const generated = await import(pathToFileURL(join(state.root, '.stone', ENVIRONMENT_MODULE)).href)
  let seen: unknown

  const probe = defineConfig((blueprint) => {
    blueprint.add('stone.adapters', [{
      platform: 'probe',
      default: true,
      resolver: (bp: any) => ({ run: async () => { seen = bp.get('stone.env') } })
    }])
  })

  await stoneApp({
    modules: [defineStoneApp(() => 'ok', declaration), ...before, ...Object.values(generated), probe]
  }).run()

  return seen
}

/** A build context for the run of a given command, carrying the plugins it loaded. */
const runOf = (command: string, plugins: unknown[] = []): ConsoleContext => {
  const blueprint = Config.create()
  blueprint.set('stone.builder.loadedPlugins', plugins)
  // As the CLI registers them: the alias a developer types is resolved through this list.
  blueprint.set('stone.adapter.commands', [serveCommandOptions, previewCommandOptions].map((options) => ({ options, isClass: true })))
  return { blueprint, commandOutput: {}, event: { getMetadataValue: () => command } } as unknown as ConsoleContext
}

describe('the environment a command contributes', () => {
  beforeEach(() => {
    state.root = mkdtempSync(join(tmpdir(), 'stone-environment-'))
    // The generated module imports `@stone-js/core`, which must resolve from where it is written.
    symlinkSync(resolve(here, '../../node_modules'), join(state.root, 'node_modules'), 'dir')
  })

  afterEach(() => { rmSync(state.root, { recursive: true, force: true }) })

  /** Start a run of the given command, the way the CLI does before it generates the entry. */
  const prepare = async (context: ConsoleContext): Promise<void> => {
    await RunStonePluginsPrepareMiddleware(context, async (ctx) => ctx.blueprint)
  }

  const written = (): boolean => existsSync(join(state.root, '.stone', ENVIRONMENT_MODULE))

  describe('which command implies it', () => {
    it.each(['dev', 'serve'])('`stone %s` is a developer at work, so it contributes', async (command) => {
      await prepare(runOf(command))

      expect(written()).toBe(true)
    })

    it.each(['build', 'prod', 'preview', 'export', 'console', 'migrate', ''])('`stone %s` implies nothing, so it contributes nothing', async (command) => {
      await prepare(runOf(command))

      expect(written()).toBe(false)
    })
  })

  describe('what the start of a run does', () => {
    it('writes the module and registers it for the application, under the dev server, with no plugin at all', async () => {
      const context = runOf('dev')

      await prepare(context)

      expect(written()).toBe(true)
      expect(context.blueprint.get('stone.builder.pluginModules')).toEqual([`./${ENVIRONMENT_MODULE}`])
    })

    it('writes nothing for a build, so a production artifact carries no such code', async () => {
      const context = runOf('build')

      await prepare(context)

      expect(written()).toBe(false)
      expect(context.blueprint.get('stone.builder.pluginModules')).toBeUndefined()
    })

    it('registers it once however many times the dev server rebuilds, and keeps the other modules', async () => {
      const context = runOf('dev')
      context.blueprint.set('stone.builder.pluginModules', ['./plugins/i18n.mjs'])

      await prepare(context)
      await prepare(context)

      expect(context.blueprint.get('stone.builder.pluginModules')).toEqual(['./plugins/i18n.mjs', `./${ENVIRONMENT_MODULE}`])
    })

    it('contributes it ahead of what a plugin adds, and keeps what the plugin adds', async () => {
      const plugin = { name: 'x', onPrepare: (ctx: any) => ctx.addModule('./plugins/x.mjs') }
      const context = runOf('dev', [{ plugin, source: 'config' }])

      await prepare(context)

      expect(context.blueprint.get('stone.builder.pluginModules')).toEqual([`./${ENVIRONMENT_MODULE}`, './plugins/x.mjs'])
    })

    it('writes it again after the directory is emptied, and leaves no stale module behind', async () => {
      const stale = join(state.root, '.stone', 'plugins', 'removed.mjs')
      mkdirSync(dirname(stale), { recursive: true })
      writeFileSync(stale, 'export {}', 'utf-8')

      await prepare(runOf('dev'))

      expect(existsSync(stale)).toBe(false)
      expect(written()).toBe(true)
    })
  })

  describe('what the module does once the application boots', () => {
    beforeEach(async () => { await prepare(runOf('dev')) })

    it('supplies development in place of the framework default', async () => {
      expect(await bootEnvironment({ name: 'app' })).toBe('development')
    })

    it('supplies development when the application declares no value at all', async () => {
      // A blueprint that never merged the framework defaults has no value to replace.
      expect(await bootEnvironment({ name: 'app', env: undefined })).toBe('development')
    })

    it('leaves a value the application declared on itself', async () => {
      expect(await bootEnvironment({ name: 'app', env: 'test' })).toBe('test')
    })

    it('loses to an application configuration, even one declared before it', async () => {
      const pin = defineConfig((blueprint) => { blueprint.set('stone.env', 'production') })

      expect(await bootEnvironment({ name: 'app' }, [pin])).toBe('production')
    })
  })
})

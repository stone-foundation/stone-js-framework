import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IBlueprint } from '@stone-js/core'
import { builder } from '../src/options/BuilderConfig'
import { CliError } from '../src/errors/CliError'
import { getStoneBuilderConfig } from '../src/utils'
import { getRollupConfig } from '../src/server/server-utils'
import { resolveFirstPartyPlugin } from '../src/plugins/loadPlugins'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'

/**
 * What the CLI does with the files it loads for the developer when they are there but broken, with
 * real files in a real project directory. The process-level version of this, with the real command
 * line, is in `tests/process/broken-module.spec.ts`; this one is what the coverage gate sees, and it
 * reaches the cases a command line makes slow to set up (the `.js` spellings, the plugin shapes).
 */
describe('files the CLI loads that are there but broken', () => {
  let dir: string

  const write = (name: string, source: string): void => {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), source)
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'stone-cli-broken-module-'))
    write('package.json', JSON.stringify({ type: 'module' }))
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(dir, { recursive: true, force: true })
  })

  describe('getStoneBuilderConfig', () => {
    it('gives the defaults to a project with no stone.config', async () => {
      expect(await getStoneBuilderConfig()).toEqual(builder)
    })

    it('merges a stone.config that loads', async () => {
      write('stone.config.mjs', 'export default { target: "my-target" }')

      expect(await getStoneBuilderConfig()).toMatchObject({ ...builder, target: 'my-target' })
    })

    it('merges a stone.config.js when there is no stone.config.mjs', async () => {
      write('stone.config.js', 'export default { target: "my-js-target" }')

      expect(await getStoneBuilderConfig()).toMatchObject({ ...builder, target: 'my-js-target' })
    })

    it.each([
      // What a syntax error says is the loader's wording: Node's, or the test runner's own.
      ['does not parse', 'export default {', /Unexpected|invalid JS syntax/],
      ['throws while it runs', 'throw new Error("config-exploded")', /config-exploded/],
      ['imports something that is not there', 'import "./absent.mjs"', /absent\.mjs/]
    ])('refuses a stone.config.mjs that %s, naming the file', async (_, source, reason) => {
      write('stone.config.mjs', source)

      const error = await getStoneBuilderConfig().catch((reason) => reason)

      expect(error).toBeInstanceOf(CliError)
      expect(error.message).toContain('Cannot load ./stone.config.mjs')
      expect(error.message).toMatch(reason)
    })

    it('refuses a stone.config.js that throws, when it is the one there is', async () => {
      write('stone.config.js', 'throw new Error("js-config-exploded")')

      await expect(getStoneBuilderConfig()).rejects.toThrow('Cannot load ./stone.config.js: js-config-exploded')
    })

    it('keeps the original error as the cause', async () => {
      write('stone.config.mjs', 'throw new Error("config-exploded")')

      const error = await getStoneBuilderConfig().catch((reason) => reason)

      expect(error.cause).toBeInstanceOf(Error)
      expect(error.cause.message).toBe('config-exploded')
    })

    it('reports a module that throws something that is not an Error', async () => {
      write('stone.config.mjs', 'throw "just a string"')

      await expect(getStoneBuilderConfig()).rejects.toThrow('Cannot load ./stone.config.mjs: just a string')
    })
  })

  describe('getRollupConfig', () => {
    const blueprint = (rollup: object = { build: { input: 'default-build' }, bundle: { input: 'default-bundle' } }): IBlueprint =>
      ({ get: () => rollup }) as unknown as IBlueprint

    it('keeps the blueprint configuration when there is no rollup.config', async () => {
      expect(await getRollupConfig(blueprint())).toEqual({ input: 'default-build' })
    })

    it.each([['rollup.config.mjs'], ['rollup.config.js']])('replaces the configuration with the one in %s', async (file) => {
      write(file, 'export const rollupBuildConfig = { input: "my-build" }\nexport const rollupBundleConfig = { input: "my-bundle" }')

      expect(await getRollupConfig(blueprint())).toEqual({ input: 'my-build' })
      expect(await getRollupConfig(blueprint(), 'bundle')).toEqual({ input: 'my-bundle' })
    })

    it.each([['rollup.config.mjs'], ['rollup.config.js']])('refuses %s when it does not load, instead of falling back to the defaults', async (file) => {
      write(file, 'export const rollupBuildConfig = {')

      const error = await getRollupConfig(blueprint()).catch((reason) => reason)

      expect(error).toBeInstanceOf(CliError)
      expect(error.message).toContain(`Cannot load ${file}`)
    })

    it('reports a rollup.config that imports something that is not there', async () => {
      write('rollup.config.mjs', 'import "./absent-plugin.mjs"')

      await expect(getRollupConfig(blueprint())).rejects.toThrow('absent-plugin.mjs')
    })

    it('reports a rollup.config that throws something that is not an Error', async () => {
      write('rollup.config.mjs', 'throw "just a string"')

      await expect(getRollupConfig(blueprint())).rejects.toThrow('Cannot load rollup.config.mjs: just a string')
    })
  })

  describe('resolveFirstPartyPlugin', () => {
    // A plugin is an extra: one that cannot load is skipped, never fatal (see `loadPlugins.ts`).
    const installPlugin = (source: string): void => {
      write('node_modules/@stone-js/some-plugin/package.json', JSON.stringify({ name: '@stone-js/some-plugin', stone: { cliPlugin: './cli.mjs' } }))
      write('node_modules/@stone-js/some-plugin/cli.mjs', source)
    }

    it('loads a plugin that advertises a module that loads', async () => {
      installPlugin('export default { name: "some-plugin" }')

      expect(await resolveFirstPartyPlugin('@stone-js/some-plugin')).toEqual({ name: 'some-plugin' })
    })

    it.each([
      ['does not parse', 'export default {'],
      ['throws while it loads', 'throw new Error("plugin-exploded")'],
      ['imports something that is not there', 'import "./absent.mjs"\nexport default { name: "some-plugin" }']
    ])('skips a plugin whose module %s', async (_, source) => {
      installPlugin(source)

      expect(await resolveFirstPartyPlugin('@stone-js/some-plugin')).toBeUndefined()
    })

    it('skips a plugin whose advertised module is not there', async () => {
      write('node_modules/@stone-js/some-plugin/package.json', JSON.stringify({ name: '@stone-js/some-plugin', stone: { cliPlugin: './missing.mjs' } }))

      expect(await resolveFirstPartyPlugin('@stone-js/some-plugin')).toBeUndefined()
    })
  })
})

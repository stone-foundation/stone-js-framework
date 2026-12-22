import path from 'node:path'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { cleanup, createCliProject, DEADLINE_MS, runCli } from './cliProject'

/**
 * A module the CLI loads on the developer's behalf (their `stone.config`, a build override) that is
 * there but does not load is a defect to report, not a file to ignore.
 *
 * `importModule` used to answer `undefined` to every failure, so the CLI took a configuration with
 * a typo in it for a project with no configuration and went on with the defaults: the build ran,
 * with the wrong settings, and nothing said why. These runs use the real CLI on a throwaway project
 * with real files, because what is being asked is what the developer sees, and a double could not
 * tell "the file is not there" from "the file is there and broken".
 */
describe('a module the CLI loads that is there but broken', () => {
  afterEach(cleanup)

  const BUILD = "console.log('BUILD-RAN')"

  const brokenConfig = async (source: string): Promise<Awaited<ReturnType<typeof runCli>>> => {
    const dir = createCliProject({ build: BUILD })
    writeFileSync(path.join(dir, 'stone.config.mjs'), source, 'utf-8')
    return await runCli(dir, ['build'])
  }

  it('ends the build with a failure when stone.config does not parse', async () => {
    const outcome = await brokenConfig('export default {')

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('Cannot load ./stone.config.mjs')
    expect(outcome.output).not.toContain('BUILD-RAN')
  }, DEADLINE_MS + 5000)

  it('ends the build with a failure when stone.config throws, and says what it threw', async () => {
    const outcome = await brokenConfig("throw new Error('the-config-exploded')")

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('Cannot load ./stone.config.mjs: the-config-exploded')
    expect(outcome.output).not.toContain('BUILD-RAN')
  }, DEADLINE_MS + 5000)

  it('ends the build with a failure when stone.config imports something that is not there, and names it', async () => {
    const outcome = await brokenConfig("import './a-helper-nobody-wrote.mjs'\nexport default {}")

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('Cannot load ./stone.config.mjs')
    expect(outcome.output).toContain('a-helper-nobody-wrote.mjs')
    expect(outcome.output).not.toContain('BUILD-RAN')
  }, DEADLINE_MS + 5000)

  it('reports a broken stone.config.js as well, when there is no stone.config.mjs', async () => {
    const dir = createCliProject({ build: BUILD })
    rmSync(path.join(dir, 'stone.config.mjs'))
    writeFileSync(path.join(dir, 'stone.config.js'), "throw new Error('the-js-config-exploded')", 'utf-8')

    const outcome = await runCli(dir, ['build'])

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(1)
    expect(outcome.output).toContain('Cannot load ./stone.config.js: the-js-config-exploded')
  }, DEADLINE_MS + 5000)

  it('still answers in a project that has no stone.config at all', async () => {
    const dir = createCliProject({ build: BUILD })
    rmSync(path.join(dir, 'stone.config.mjs'))
    // Without a config the project is still a Stone project when it depends on the core, and the
    // defaults apply. `cache-clear` needs no build target of its own to answer.
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', private: true, type: 'module', dependencies: { '@stone-js/core': '*' } }), 'utf-8')

    const outcome = await runCli(dir, ['cache-clear'])

    expect(outcome.timedOut).toBe(false)
    expect(outcome.code).toBe(0)
  }, DEADLINE_MS + 5000)

  describe('a first-party plugin that advertises a CLI module which does not load', () => {
    // The plugin loader documents that a broken dependency never breaks the build: a plugin is a
    // bonus, and one that cannot load is skipped. That is the one place where the silence was
    // wanted, so it must survive importModule starting to report.
    const withPlugin = (source: string): string => {
      const dir = createCliProject({ build: BUILD })
      const plugin = path.join(dir, 'node_modules', '@stone-js', 'broken-plugin')
      mkdirSync(plugin, { recursive: true })
      writeFileSync(path.join(plugin, 'package.json'), JSON.stringify({ name: '@stone-js/broken-plugin', type: 'module', stone: { cliPlugin: './cli.mjs' } }), 'utf-8')
      writeFileSync(path.join(plugin, 'cli.mjs'), source, 'utf-8')
      writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', private: true, type: 'module', dependencies: { '@stone-js/broken-plugin': '*' } }), 'utf-8')
      return dir
    }

    it.each([
      ['does not parse', 'export default {'],
      ['throws while it loads', "throw new Error('plugin-exploded')"],
      ['imports something that is not there', "import './absent.mjs'\nexport default {}"]
    ])('builds anyway when the module %s', async (_, source) => {
      const outcome = await runCli(withPlugin(source), ['build'])

      expect(outcome.timedOut).toBe(false)
      expect(outcome.code).toBe(0)
      expect(outcome.output).toContain('BUILD-RAN')
    }, DEADLINE_MS + 5000)
  })
})

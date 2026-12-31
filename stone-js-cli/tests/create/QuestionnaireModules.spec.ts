import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Questionnaire } from '../../src/create/Questionnaire'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

vi.mock('@stone-js/filesystem', async () => ({
  // A directory that never exists, so the questionnaire never asks about overwriting it.
  basePath: (...args: string[]) => join('/nonexistent-stone-cli-test', ...args)
}))

vi.mock('../../src/create/StarterContract', () => ({
  getAvailableStarters: vi.fn(async () => [{ value: 'template', title: 'Template', provider: 'p', dir: '/d', path: '.' }])
}))

type Option = Record<'value' | 'title', string>

/**
 * Runs the real questionnaire to the end, answering "nothing" to the module prompt, and returns
 * the options that prompt put in front of the user. Only the terminal is replaced.
 */
async function offeredModules (): Promise<Option[]> {
  let offered: Option[] = []

  const context: any = {
    commandInput: {
      ask: async () => 'my-app',
      confirm: async () => true,
      choice: async (message: string, options: Option[]) => {
        if (message === 'Stone modules: ') {
          offered = options
          return []
        }
        return options[0].value
      }
    },
    commandOutput: { info: () => undefined, format: { blue: (value: string) => value } },
    blueprint: { get: (key: string, fallback?: unknown) => key === 'stone.createApp.projectName' ? 'my-app' : fallback }
  }

  await Questionnaire.create(context).getAnswers()

  return offered
}

/**
 * Every package of the workspace this suite runs in, as the registry will carry it.
 */
function workspacePackages (): Array<{ name: string, private: boolean }> {
  const root = fileURLToPath(new URL('../../../', import.meta.url))

  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('stone-js'))
    .map((entry) => join(root, entry.name, 'package.json'))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')))
    .map(({ name, private: isPrivate }) => ({ name, private: isPrivate === true }))
}

/**
 * Published packages the questionnaire is right NOT to offer as a module, and why. Anything
 * published and absent from both this table and the questionnaire is a module nobody can pick.
 */
const NOT_OFFERED: Record<string, string> = {
  // Development tools: not part of the application.
  '@stone-js/cli': 'the build tool, already a development dependency of every starter',
  '@stone-js/create': 'the scaffolder running this very questionnaire',
  '@stone-js/mcp-dev': 'development tooling, installed with `-D` by whoever wants it',
  '@stone-js/testing': 'already a development dependency of every starter; picked here it would be installed as a runtime one and move out of `devDependencies`',
  // Starter packs: chosen at the "Starter template" prompt, not here.
  '@stone-js/starters': 'the starter pack itself',
  '@stone-js/blog-starters': 'a starter pack, requested with `--starters`',
  // Building blocks that come with the module or adapter that needs them.
  '@stone-js/core': 'the kernel, already a dependency of every starter',
  '@stone-js/config': 'internal to the kernel',
  '@stone-js/pipeline': 'internal to the kernel',
  '@stone-js/service-container': 'internal to the kernel',
  '@stone-js/http-core': 'brought by the HTTP adapters and the router',
  '@stone-js/browser-core': 'brought by the browser adapter',
  '@stone-js/use-react-core': 'brought by `use-react` and `use-react-native`'
}

describe('Questionnaire modules', () => {
  it.each([
    // Named by the issue that asked for them.
    '@stone-js/auth',
    '@stone-js/authz',
    '@stone-js/validation',
    '@stone-js/i18n',
    '@stone-js/cache',
    '@stone-js/queue',
    '@stone-js/realtime',
    '@stone-js/telemetry',
    '@stone-js/openapi',
    '@stone-js/event-bus',
    '@stone-js/cloud-file',
    '@stone-js/config-source',
    '@stone-js/filesystem',
    // Published since, and just as opt-in.
    '@stone-js/rate-limit',
    '@stone-js/notifications',
    '@stone-js/mcp'
  ])('offers %s', async (name) => {
    const offered = await offeredModules()

    expect(offered.map(({ value }) => value)).toContain(name)
  })

  it('describes every entry, once', async () => {
    const offered = await offeredModules()

    expect(offered.every(({ title }) => title.trim().length > 0)).toBe(true)
    expect(new Set(offered.map(({ value }) => value)).size).toBe(offered.length)
  })

  it('offers what the workspace publishes, and nothing it does not', async () => {
    const offered = (await offeredModules()).map(({ value }) => value)
    const published = workspacePackages().filter(({ private: isPrivate }) => !isPrivate).map(({ name }) => name)

    // A published package that is neither offered nor excused is a package no new app can pick.
    expect(published.filter((name) => !offered.includes(name) && NOT_OFFERED[name] === undefined)).toEqual([])
    // An entry that names no published package would make the scaffold fail at install time.
    expect(offered.filter((name) => !published.includes(name))).toEqual([])
    // An excuse for something offered, or for something that no longer exists, is stale.
    expect(Object.keys(NOT_OFFERED).filter((name) => offered.includes(name) || !published.includes(name))).toEqual([])
  })
})

import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { CliError } from '../../src/errors/CliError'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { InstallDependenciesMiddleware } from '../../src/create/CreateAppMiddleware'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))

/**
 * `monorepo-declarative` is an official starter, and it is a pnpm workspace. Scaffolded with the
 * defaults (`npm`, and Vitest as the test runner) it ended with a project that could not be
 * installed: `npm install` does not read `pnpm-workspace.yaml`, so no package of the workspace got its
 * dependencies; and with pnpm chosen, `pnpm add vitest` stopped on ERR_PNPM_ADDING_TO_ROOT, after the
 * files were already written. These tests run the install step against a folder that holds the real
 * file a pnpm workspace is recognised by, and look at the commands a user's machine would run.
 */
describe('installing a starter that is a pnpm workspace', () => {
  let destDir: string
  let answers: Record<string, unknown>
  const warn = vi.fn()
  const info = vi.fn()
  const add = vi.fn((key: string, value: Record<string, unknown>) => { answers = { ...answers, ...value } })

  const contextFor = (chosen: Record<string, unknown>): any => {
    answers = { destDir, modules: [], testing: 'vitest', ...chosen }
    return {
      commandOutput: { info, warn },
      blueprint: { get: vi.fn((key: string, fallback?: unknown) => (key === 'stone.createApp' ? answers : fallback)), add }
    }
  }

  const ranCommands = (): string[][] => vi.mocked(execFileSync).mock.calls.map(([command, args]) => [command as string, ...(args as string[])])

  beforeEach(() => {
    vi.clearAllMocks()
    destDir = mkdtempSync(join(tmpdir(), 'stone-cli-workspace-'))
    // The step reads the manifest again once the packages are installed.
    writeFileSync(join(destDir, 'package.json'), JSON.stringify({ name: 'starter' }))
  })

  afterEach(() => { rmSync(destDir, { recursive: true, force: true }) })

  const makeWorkspace = (): void => {
    writeFileSync(join(destDir, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n  - 'packages/*'\n")
    mkdirSync(join(destDir, 'apps'))
  }

  it('installs with pnpm even when npm was chosen, and says so', async () => {
    makeWorkspace()
    const next = vi.fn(async (value: any) => value)

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'npm' }), next)

    expect(ranCommands().every(([command]) => command === 'pnpm')).toBe(true)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('pnpm workspace'))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not with npm'))
    expect(next).toHaveBeenCalled()
  })

  it('tells the steps that follow which manager was used, so the printed commands are the right ones', async () => {
    makeWorkspace()

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'yarn' }), vi.fn(async (value: any) => value))

    expect(answers.packageManager).toBe('pnpm')
  })

  it('adds the test runner to the root of the workspace, which pnpm refuses unless it is told to', async () => {
    makeWorkspace()

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'pnpm' }), vi.fn(async (value: any) => value))

    // `add` installs the root only: the second command is what gives every package its dependencies.
    expect(ranCommands()).toEqual([
      ['pnpm', 'add', '--workspace-root', '--save-dev', 'vitest', '@vitest/coverage-v8'],
      ['pnpm', 'install']
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('adds the chosen modules to the root as well', async () => {
    makeWorkspace()

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'pnpm', modules: ['@stone-js/validation'], testing: '' }), vi.fn(async (value: any) => value))

    expect(ranCommands()).toEqual([['pnpm', 'add', '--workspace-root', '@stone-js/validation'], ['pnpm', 'install']])
  })

  it('still installs every package of the workspace when there is nothing to add', async () => {
    makeWorkspace()

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'pnpm', testing: '' }), vi.fn(async (value: any) => value))

    expect(ranCommands()).toEqual([['pnpm', 'install']])
  })

  it('installs an ordinary project that has no module and no test runner to add', async () => {
    await InstallDependenciesMiddleware(contextFor({ packageManager: 'npm', testing: '' }), vi.fn(async (value: any) => value))

    expect(ranCommands()).toEqual([['npm', 'install']])
  })

  it('says that pnpm is missing, rather than leaving a bare spawn error, when the user never chose it', async () => {
    makeWorkspace()
    vi.mocked(execFileSync).mockImplementationOnce((() => { throw Object.assign(new Error('spawnSync pnpm ENOENT'), { code: 'ENOENT' }) }) as any)

    await expect(
      InstallDependenciesMiddleware(contextFor({ packageManager: 'npm' }), vi.fn())
    ).rejects.toThrow(/pnpm workspace and pnpm is not installed/)
  })

  it('leaves any other install failure as it was', async () => {
    makeWorkspace()
    const failure = Object.assign(new Error('exit 1'), { status: 1 })
    vi.mocked(execFileSync).mockImplementationOnce((() => { throw failure }) as any)

    await expect(InstallDependenciesMiddleware(contextFor({ packageManager: 'pnpm' }), vi.fn())).rejects.toBe(failure)
  })

  it('leaves an ordinary project alone: the manager that was chosen, no root flag', async () => {
    const next = vi.fn(async (value: any) => value)

    await InstallDependenciesMiddleware(contextFor({ packageManager: 'npm' }), next)

    expect(ranCommands()).toEqual([['npm', 'install', '--save-dev', 'vitest', '@vitest/coverage-v8']])
    expect(warn).not.toHaveBeenCalled()
  })

  it('does not look for a workspace when the project folder is not known', async () => {
    await expect(
      InstallDependenciesMiddleware(contextFor({ destDir: undefined, packageManager: 'npm' }), vi.fn(async (value: any) => value))
    ).resolves.toBeDefined()

    expect(ranCommands()).toEqual([['npm', 'install', '--save-dev', 'vitest', '@vitest/coverage-v8']])
  })

  it('still refuses a package manager it does not know', async () => {
    makeWorkspace()

    await expect(InstallDependenciesMiddleware(contextFor({ packageManager: 'bun' }), vi.fn())).rejects.toThrow(CliError)
  })
})

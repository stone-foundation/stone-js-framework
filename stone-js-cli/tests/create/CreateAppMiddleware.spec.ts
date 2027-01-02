import fsExtra from 'fs-extra'
import { simpleGit } from 'simple-git'
import { execFileSync } from 'child_process'
import { CliError } from '../../src/errors/CliError'
import { formatStarterList, getAvailableStarters, materializeStarter } from '../../src/create/StarterContract'
import { deriveVanilla } from '../../src/create/vanilla'
import { CloneStarterMiddleware, ConfigureTestingMiddleware, ConvertToVanillaMiddleware, FinalizeMiddleware, InstallDependenciesMiddleware } from '../../src/create/CreateAppMiddleware'

vi.mock('../../src/create/StarterContract', () => ({
  getAvailableStarters: vi.fn(),
  materializeStarter: vi.fn(),
  formatStarterList: vi.fn(() => '  - other (p)')
}))

vi.mock('../../src/create/vanilla', () => ({
  deriveVanilla: vi.fn(() => ['/dest/my-app/app/Application.js'])
}))

vi.mock('fs-extra', () => ({
  default: {
    copySync: vi.fn(),
    existsSync: vi.fn(),
    removeSync: vi.fn(),
    renameSync: vi.fn(),
    readJsonSync: vi.fn(),
    writeJsonSync: vi.fn(),
    pathExistsSync: vi.fn()
  }
}))

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn()
}))

vi.mock('simple-git', () => ({
  simpleGit: vi.fn(() => ({
    clone: vi.fn()
  }))
}))

vi.mock('@stone-js/filesystem', async () => ({
  basePath: (...args: string[]) => `/dest/${args.join('/')}`,
  tmpPath: (...args: string[]) => `/tmp/${args.join('/')}`
}))

const mockContext: any = {
  blueprint: {
    get: vi.fn((key: string, fallback?: any) => {
      if (key === 'stone.createApp') {
        return { overwrite: false, projectName: 'my-app', template: 'basic-service-declarative' }
      }
      return fallback
    }),
    add: vi.fn()
  },
  commandOutput: {
    info: vi.fn(),
    format: { green: (s: string) => s, blue: (s: string) => s, red: (s: string) => s }
  }
}

const next: any = vi.fn(async () => 'next-called')

describe('CloneStarterMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('throws if destination exists and overwrite is false', async () => {
    vi.mocked(fsExtra.pathExistsSync).mockReturnValue(true)

    await expect(CloneStarterMiddleware(mockContext, next)).rejects.toThrow(CliError)
    expect(fsExtra.pathExistsSync).toHaveBeenCalled()
  })

  it('resolves an available starter, materialises it, and adds to blueprint', async () => {
    vi.mocked(fsExtra.existsSync).mockReturnValue(true)
    vi.mocked(fsExtra.pathExistsSync).mockReturnValue(false)
    vi.mocked(fsExtra.readJsonSync).mockReturnValue({ name: 'test' })
    vi.mocked(getAvailableStarters).mockImplementation(async (_bp: any, ctx: any) => {
      ctx.output.info('collecting') // exercises the inline info callback
      return [{ value: 'basic-service-declarative', provider: 'p', dir: '/d', path: '.' }]
    })

    const result = await CloneStarterMiddleware(mockContext, next)

    expect(fsExtra.removeSync).toHaveBeenCalled()
    expect(materializeStarter).toHaveBeenCalledWith(
      expect.objectContaining({ value: 'basic-service-declarative' }),
      expect.any(String)
    )
    expect(fsExtra.readJsonSync).toHaveBeenCalled()
    expect(mockContext.blueprint.add).toHaveBeenCalledWith('stone.createApp', expect.objectContaining({
      destDir: expect.any(String),
      packageJson: { name: 'test' }
    }))
    expect(result).toBe('next-called')
  })

  it('falls back to the first available starter when the template is unknown', async () => {
    vi.mocked(fsExtra.pathExistsSync).mockReturnValue(false)
    vi.mocked(fsExtra.readJsonSync).mockReturnValue({ name: 'test' })
    vi.mocked(getAvailableStarters).mockResolvedValue([{ value: 'other', provider: 'p', dir: '/d', path: '.' }])
    mockContext.blueprint.get.mockImplementation((key: string) =>
      key === 'stone.createApp' ? { overwrite: true, projectName: 'my-app', template: 'does-not-exist' } : undefined
    )

    await CloneStarterMiddleware(mockContext, next)
    expect(materializeStarter).toHaveBeenCalledWith(expect.objectContaining({ value: 'other' }), expect.any(String))
  })

  it('throws and lists the available ids when an explicitly requested starter is unknown', async () => {
    vi.mocked(fsExtra.pathExistsSync).mockReturnValue(false)
    vi.mocked(fsExtra.readJsonSync).mockReturnValue({ name: 'test' })
    vi.mocked(getAvailableStarters).mockResolvedValue([{ value: 'other', provider: 'p', dir: '/d', path: '.' }])
    mockContext.blueprint.get.mockImplementation((key: string) =>
      key === 'stone.createApp'
        ? { overwrite: true, projectName: 'my-app', template: 'typo-here', templateExplicit: true }
        : undefined
    )

    // An explicit --starter that matches nothing must fail, never scaffold something else.
    await expect(CloneStarterMiddleware(mockContext, next)).rejects.toThrow(/Unknown starter "typo-here"/)
    expect(materializeStarter).not.toHaveBeenCalled()
    expect(formatStarterList).toHaveBeenCalled()
  })

  it('throws when no starter is available', async () => {
    vi.mocked(fsExtra.pathExistsSync).mockReturnValue(false)
    vi.mocked(getAvailableStarters).mockResolvedValue([])
    await expect(CloneStarterMiddleware(mockContext, next)).rejects.toThrow(CliError)
  })
})

describe('InstallDependenciesMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // An ordinary project: no `pnpm-workspace.yaml` in the folder (`pnpm-workspace-starter.spec.ts` has the workspace).
    vi.mocked(fsExtra.existsSync).mockReturnValue(false)
    vi.mocked(mockContext.blueprint.get).mockReturnValue({
      testing: 'vitest',
      destDir: '/dest/my-app',
      modules: ['@stone-js/core'],
      packageManager: 'npm'
    })
  })

  it('should throw an exception if package manager is not supported', async () => {
    vi.mocked(mockContext.blueprint.get).mockReturnValue({
      testing: 'vitest',
      destDir: '/dest/my-app',
      modules: ['@stone-js/core'],
      packageManager: 'patate'
    })
    await expect(InstallDependenciesMiddleware(mockContext, next)).rejects.toThrow(CliError)
  })

  it('installs the chosen modules, and the test runner as a development dependency', async () => {
    // Two calls, because a test runner is not a runtime dependency. It was installed as one: a
    // deployed application shipped Vitest, and a starter that already declared it in
    // `devDependencies` had it moved there.
    const result = await InstallDependenciesMiddleware(mockContext, next)

    expect(mockContext.commandOutput.info).toHaveBeenCalledWith('Installing packages. This might take a while...')
    expect(execFileSync).toHaveBeenCalledWith(
      'npm',
      ['install', '@stone-js/core'],
      { cwd: '/dest/my-app', shell: false, stdio: 'inherit' }
    )
    expect(execFileSync).toHaveBeenCalledWith(
      'npm',
      ['install', '--save-dev', 'vitest', '@vitest/coverage-v8'],
      { cwd: '/dest/my-app', shell: false, stdio: 'inherit' }
    )
    expect(result).toBe('next-called')
  })

  it('installs nothing extra when no runner was chosen', async () => {
    mockContext.blueprint.get.mockReturnValue({
      testing: '',
      destDir: '/dest/my-app',
      modules: ['@stone-js/core'],
      packageManager: 'npm'
    })

    await InstallDependenciesMiddleware(mockContext, next)

    expect(execFileSync).toHaveBeenCalledTimes(1)
  })

  it('installs any runner it was given, not only Vitest', async () => {
    // The prompt offers Vitest, but the configuration is not the prompt: a runner named there must
    // still be installed, and only Vitest brings a coverage provider along.
    mockContext.blueprint.get.mockReturnValue({
      testing: 'jest',
      destDir: '/dest/my-app',
      modules: [],
      packageManager: 'npm'
    })

    await InstallDependenciesMiddleware(mockContext, next)

    expect(execFileSync).toHaveBeenCalledWith(
      'npm',
      ['install', '--save-dev', 'jest'],
      { cwd: '/dest/my-app', shell: false, stdio: 'inherit' }
    )
  })

  it('re-reads package.json after install so the chosen modules survive finalize', async () => {
    const installed = { name: 'app', dependencies: { '@stone-js/core': '^0.8.3', '@stone-js/router': '^0.8.3' } }
    vi.mocked(fsExtra.readJsonSync).mockReturnValue(installed)

    await InstallDependenciesMiddleware(mockContext, next)

    // The freshly-installed manifest (with the modules) must be pushed back onto the blueprint,
    // otherwise FinalizeMiddleware would rewrite the stale pre-install copy and drop the modules.
    expect(mockContext.blueprint.add).toHaveBeenCalledWith('stone.createApp', { packageJson: installed })
  })

  it('uses yarn if selected as package manager', async () => {
    mockContext.blueprint.get.mockReturnValue({
      testing: 'jest',
      destDir: '/dest/my-app',
      modules: ['@stone-js/core'],
      packageManager: 'yarn'
    })

    await InstallDependenciesMiddleware(mockContext, next)

    expect(execFileSync).toHaveBeenCalledWith(
      'yarn',
      ['add', '@stone-js/core'],
      { cwd: '/dest/my-app', shell: false, stdio: 'inherit' }
    )
    // Yarn spells the same intent differently.
    expect(execFileSync).toHaveBeenCalledWith(
      'yarn',
      ['add', '--dev', 'jest'],
      { cwd: '/dest/my-app', shell: false, stdio: 'inherit' }
    )
  })
})

describe('ConfigureTestingMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockContext.blueprint.get.mockReturnValue({
      typing: 'vanilla',
      testing: 'vitest',
      destDir: '/dest/my-app',
      packageJson: {
        scripts: {
          test: 'vitest run',
          'test:cvg': 'vitest run --coverage'
        }
      }
    })
  })

  it('renames vitest config to JS if typing is vanilla and testing is vitest', async () => {
    await ConfigureTestingMiddleware(mockContext, next)

    expect(fsExtra.renameSync).toHaveBeenCalledWith(
      '/dest/my-app/vitest.config.ts',
      '/dest/my-app/vitest.config.js'
    )
    expect(fsExtra.removeSync).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('removes test scripts and vitest config if testing is not vitest', async () => {
    mockContext.blueprint.get.mockReturnValue({
      testing: 'none',
      destDir: '/dest/my-app',
      packageJson: {
        scripts: {
          test: 'vitest run',
          'test:cvg': 'vitest run --coverage'
        }
      }
    })

    await ConfigureTestingMiddleware(mockContext, next)

    expect(fsExtra.removeSync).toHaveBeenCalledWith('/dest/my-app/vitest.config.ts')
    expect(mockContext.blueprint.get().packageJson.scripts).not.toHaveProperty('test')
    expect(mockContext.blueprint.get().packageJson.scripts).not.toHaveProperty('test:cvg')
  })
})

describe('FinalizeMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockContext.commandOutput.breakLine = vi.fn()
    mockContext.commandOutput.succeed = vi.fn()
    mockContext.commandOutput.show = vi.fn()
    mockContext.commandOutput.warn = vi.fn()

    mockContext.blueprint.get.mockReturnValue({
      packageJson: { name: 'my-app' },
      destDir: '/path/to/my-app',
      projectName: 'my-app',
      packageManager: 'npm',
      initGit: true
    })
  })

  it.each([
    ['/path/to/My Shop', 'my-shop'],
    ['/path/to/__app--', 'app'],
    ['/path/to/.-_x-y-', 'x-y'],
    ['/path/to/a----b', 'a----b']
  ])('makes the package name of the directory %s: %s', async (destDir, expected) => {
    mockContext.blueprint.get.mockReturnValue({
      packageJson: { name: 'starter' },
      destDir,
      projectName: destDir.split('/').pop(),
      packageManager: 'npm',
      initGit: false
    })

    await FinalizeMiddleware(mockContext, next)

    expect(fsExtra.writeJsonSync).toHaveBeenCalledWith(`${destDir}/package.json`, { name: expected }, { spaces: 2 })
  })

  it('leaves the name of the starter when nothing valid can be made of the directory', async () => {
    mockContext.blueprint.get.mockReturnValue({
      packageJson: { name: 'starter' },
      destDir: '/path/to/---',
      projectName: '---',
      packageManager: 'npm',
      initGit: false
    })

    await FinalizeMiddleware(mockContext, next)

    expect(fsExtra.writeJsonSync).toHaveBeenCalledWith('/path/to/---/package.json', { name: 'starter' }, { spaces: 2 })
  })

  it('names a directory made of a very long run of dashes without slowing down', async () => {
    const destDir = `/path/to/a${'-'.repeat(200_000)}b`
    mockContext.blueprint.get.mockReturnValue({
      packageJson: { name: 'starter' },
      destDir,
      projectName: 'a',
      packageManager: 'npm',
      initGit: false
    })
    const startedAt = Date.now()

    await FinalizeMiddleware(mockContext, next)

    expect(Date.now() - startedAt).toBeLessThan(1000)
  })

  it('still finishes, with a warning, when git cannot make the first commit', async () => {
    const mockGit = {
      init: vi.fn().mockResolvedValue(undefined),
      add: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockRejectedValue(new Error('Author identity unknown\n\n*** Please tell me who you are.'))
    }

    vi.mocked(simpleGit).mockReturnValue(mockGit as any)

    await FinalizeMiddleware(mockContext, next)

    expect(mockContext.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('(Author identity unknown)'))
    expect(mockContext.commandOutput.succeed).toHaveBeenCalledWith('Successfully created Stone\'s project "my-app"')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('names a commit failure that is not an Error too', async () => {
    const mockGit = {
      init: vi.fn().mockResolvedValue(undefined),
      add: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockRejectedValue('denied')
    }

    vi.mocked(simpleGit).mockReturnValue(mockGit as any)

    await FinalizeMiddleware(mockContext, next)

    expect(mockContext.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('(denied)'))
  })

  it('writes package.json and initializes git repo if requested', async () => {
    const mockGit = {
      init: vi.fn().mockResolvedValue(undefined),
      add: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined)
    }

    vi.mocked(simpleGit).mockReturnValue(mockGit as any)

    await FinalizeMiddleware(mockContext, next)

    expect(fsExtra.writeJsonSync).toHaveBeenCalledWith(
      '/path/to/my-app/package.json',
      { name: 'my-app' },
      { spaces: 2 }
    )

    expect(mockGit.init).toHaveBeenCalled()
    expect(mockGit.add).toHaveBeenCalledWith('.')
    expect(mockGit.commit).toHaveBeenCalledWith('Initial commit')
    expect(mockContext.commandOutput.succeed).toHaveBeenCalledWith(
      'Successfully created Stone\'s project "my-app"'
    )
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('skips git initialization if initGit is false', async () => {
    mockContext.blueprint.get.mockReturnValue({
      packageJson: { name: 'my-app' },
      destDir: '/path/to/my-app',
      projectName: 'my-app',
      packageManager: 'yarn',
      initGit: false
    })

    await FinalizeMiddleware(mockContext, next)

    expect(fsExtra.writeJsonSync).toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  describe('the name written in package.json', () => {
    const written = async (projectName: string, destDir: string): Promise<unknown> => {
      mockContext.blueprint.get.mockReturnValue({
        packageJson: { name: 'basic-service-declarative', version: '1.0.0' },
        destDir,
        projectName,
        packageManager: 'npm',
        initGit: false
      })

      await FinalizeMiddleware(mockContext, next)

      return vi.mocked(fsExtra.writeJsonSync).mock.calls.at(-1)?.[1]
    }

    it('is the project that was asked for, not the starter, and the rest of the manifest stays', async () => {
      expect(await written('my-shop', '/dest/my-shop')).toEqual({ name: 'my-shop', version: '1.0.0' })
    })

    it('keeps a scoped name as typed', async () => {
      expect(await written('@acme/shop', '/dest/@acme/shop')).toMatchObject({ name: '@acme/shop' })
    })

    it('makes the name of the directory valid for npm', async () => {
      expect(await written('My Shop!', '/dest/My Shop!')).toMatchObject({ name: 'my-shop' })
      expect(await written('_private.app', '/dest/_private.app')).toMatchObject({ name: 'private.app' })
    })

    it('keeps the name of the starter when nothing valid can be made of the directory', async () => {
      expect(await written('...', '/dest/...')).toMatchObject({ name: 'basic-service-declarative' })
    })
  })
})

describe('ConvertToVanillaMiddleware', () => {
  beforeEach(() => {
    vi.mocked(deriveVanilla).mockClear()
    next.mockClear()
  })

  it('derives the app to vanilla JavaScript when typing is vanilla', async () => {
    mockContext.blueprint.get.mockReturnValue({ typing: 'vanilla', destDir: '/dest/my-app' })

    await ConvertToVanillaMiddleware(mockContext, next)

    expect(deriveVanilla).toHaveBeenCalledWith('/dest/my-app/app')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('does nothing when typing is not vanilla', async () => {
    mockContext.blueprint.get.mockReturnValue({ typing: 'typescript', destDir: '/dest/my-app' })

    await ConvertToVanillaMiddleware(mockContext, next)

    expect(deriveVanilla).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('does nothing when the destination directory is missing', async () => {
    mockContext.blueprint.get.mockReturnValue({ typing: 'vanilla', destDir: '' })

    await ConvertToVanillaMiddleware(mockContext, next)

    expect(deriveVanilla).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })
})

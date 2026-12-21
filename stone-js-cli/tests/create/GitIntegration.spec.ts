import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fetchStarter } from '../../src/create/StarterContract'
import { FinalizeMiddleware } from '../../src/create/CreateAppMiddleware'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * These tests run the real `git` through the real `simple-git`, with nothing mocked.
 *
 * The other specs of this folder replace `simple-git` by a stub, so they pass whatever shape the
 * package exports. That is how a major release that dropped its default export, or that refuses
 * a flag, would have reached users unnoticed: the stub never complains. A scaffolder that cannot
 * clone a starter or initialise a repository is broken, and only a real `git` can say so.
 */
describe('git, for real', () => {
  let workdir: string
  const previousEnv: Record<string, string | undefined> = {}

  /** Runs git in a directory, the way a user would. */
  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()

  beforeAll(() => {
    // Commits need an identity, and a CI runner has none. A private HOME gives git one without
    // touching the developer's own configuration.
    workdir = mkdtempSync(join(tmpdir(), 'stone-cli-git-'))
    const home = join(workdir, 'home')
    mkdirSync(home)
    writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Stone Test\n\temail = test@example.invalid\n[init]\n\tdefaultBranch = main\n')
    for (const key of ['HOME', 'XDG_CONFIG_HOME', 'GIT_CONFIG_GLOBAL']) { previousEnv[key] = process.env[key] }
    process.env.HOME = home
    process.env.XDG_CONFIG_HOME = home
    process.env.GIT_CONFIG_GLOBAL = join(home, '.gitconfig')
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) { delete process.env[key] } else { process.env[key] = value }
    }
    rmSync(workdir, { recursive: true, force: true })
  })

  it('clones a starter from a git repository and reads its package.json', async () => {
    const source = join(workdir, 'starter.git')
    mkdirSync(source)
    git(source, 'init', '--quiet')
    writeFileSync(join(source, 'package.json'), JSON.stringify({ name: 'git-starter' }))
    git(source, 'add', '.')
    git(source, 'commit', '--quiet', '-m', 'starter')

    const info = vi.fn()
    const fetched = await fetchStarter(`git+file://${source}`, { cwd: workdir, output: { info } })

    expect(fetched.packageJson.name).toBe('git-starter')
    expect(readFileSync(join(fetched.dir, 'package.json'), 'utf8')).toContain('git-starter')
    expect(info).toHaveBeenCalled()

    rmSync(fetched.dir, { recursive: true, force: true })
  })

  it('initialises a repository with a first commit when the project asks for one', async () => {
    const destDir = join(workdir, 'my-app')
    mkdirSync(destDir)
    writeFileSync(join(destDir, 'index.js'), 'export {}\n')

    const output = { breakLine: vi.fn(), succeed: vi.fn(), show: vi.fn() }
    const context: any = {
      commandOutput: output,
      blueprint: {
        get: vi.fn(() => ({
          destDir,
          initGit: true,
          packageManager: 'npm',
          projectName: 'my-app',
          packageJson: { name: 'my-app' }
        }))
      }
    }
    const next = vi.fn(async (value: any) => value)

    await FinalizeMiddleware(context, next)

    expect(git(destDir, 'log', '--format=%s')).toBe('Initial commit')
    expect(git(destDir, 'ls-files').split('\n').sort()).toEqual(['index.js', 'package.json'])
  })
})

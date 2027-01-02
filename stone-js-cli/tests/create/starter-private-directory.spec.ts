import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join, relative, isAbsolute } from 'node:path'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { fetchStarter, privateFetchDirectory, removeFetchedDirectories } from '../../src/create/StarterContract'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))

/**
 * A starter is fetched into a folder, and that folder used to be named after the link alone
 * (`starter-npm-stone-js-starters`), in the temporary directory every process on the machine shares.
 *
 * Two `npm create @stone-js` started together installed into the same folder and one of them died
 * with `ENOTEMPTY`. The same fixed name, on a machine other people log in to, let someone else create
 * it first and have the next scaffold read a starter they chose. These tests use the real file system
 * and check what a user can observe: each fetch has a folder of its own, nobody else can use it, and
 * it is gone when the scaffold ends.
 */
describe('the folder a starter is fetched into', () => {
  const output = { info: vi.fn() }
  const context = { cwd: tmpdir(), output }

  /** Stands for `npm install <spec> --prefix <dir>`: puts the package where npm would. */
  const installsInto = (name: string): void => {
    vi.mocked(execFileSync).mockImplementation(((_command: string, args: string[]) => {
      const prefix = args[args.indexOf('--prefix') + 1]
      const packageDir = join(prefix, 'node_modules', name)
      mkdirSync(packageDir, { recursive: true })
      writeFileSync(join(packageDir, 'package.json'), JSON.stringify({ name }))
    }) as any)
  }

  afterEach(() => { removeFetchedDirectories() })

  it('is not shared by two scaffolds that run together', async () => {
    installsInto('@acme/starters')

    const [first, second] = await Promise.all([
      fetchStarter('@acme/starters', context),
      fetchStarter('@acme/starters', context)
    ])

    expect(first.dir).not.toBe(second.dir)
    expect(first.packageJson.name).toBe('@acme/starters')
    expect(second.packageJson.name).toBe('@acme/starters')
    expect(existsSync(first.dir)).toBe(true)
    expect(existsSync(second.dir)).toBe(true)
  })

  it('does not reuse what an earlier scaffold left under the same link', async () => {
    installsInto('@acme/starters')
    const earlier = await fetchStarter('@acme/starters', context)
    writeFileSync(join(earlier.dir, 'left-behind.txt'), 'from a previous run')

    const later = await fetchStarter('@acme/starters', context)

    expect(existsSync(join(later.dir, 'left-behind.txt'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('belongs to the user who runs the scaffold and nobody else', () => {
    const root = privateFetchDirectory('starter-test-')

    expect(statSync(root).mode & 0o777).toBe(0o700)
    expect(statSync(root).uid).toBe(process.getuid?.())
  })

  it('lives in the temporary directory and keeps the name it was asked to start with', () => {
    const root = privateFetchDirectory('starter-test-')

    const inside = relative(tmpdir(), root)
    expect(isAbsolute(inside) || inside.startsWith('..')).toBe(false)
    expect(inside.startsWith('starter-test-')).toBe(true)
    expect(inside).not.toBe('starter-test-')
  })

  it('is removed when the scaffold ends, and removing twice is harmless', () => {
    const roots = [privateFetchDirectory('starter-test-'), privateFetchDirectory('starter-test-')]
    writeFileSync(join(roots[0], 'package.json'), '{}')

    removeFetchedDirectories()

    expect(roots.some(existsSync)).toBe(false)
    expect(() => removeFetchedDirectories()).not.toThrow()
  })

  it('asks to be cleaned up once, at exit, however many folders it makes', () => {
    removeFetchedDirectories()
    const once = vi.spyOn(process, 'once')

    privateFetchDirectory('starter-test-')
    privateFetchDirectory('starter-test-')
    privateFetchDirectory('starter-test-')

    expect(once.mock.calls.filter(([event]) => event === 'exit')).toEqual([['exit', removeFetchedDirectories]])
    once.mockRestore()
  })
})

import spawn from 'cross-spawn'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { argv, execPath } from 'node:process'

// Mock the dependencies
vi.mock('cross-spawn', () => {
  const spawnMock = vi.fn(() => ({
    exit: vi.fn(),
    on: vi.fn((event, callback) => {
      if (event === 'close') {
        callback()
      }
      if (event === 'error') {
        callback({ message: 'Mocked error' })
      }
    }),
  }))

  return {
    default: spawnMock
  }
})

vi.mock('node:process', async (mod) => {
  const actual = await mod()
  return {
    ...actual,
    exit: vi.fn(), // Mock exit function
    argv: ['node', 'create-stone.mjs'], // Mock default arguments
  }
})

describe('stone-init script', () => {
  it('should invoke `stone init` with additional arguments', async () => {
    vi.mocked(argv).push('stone-app', '--yes')

    // Import the script
    await import('../bin/create-stone.mjs')

    // The binary comes from the installed `@stone-js/cli`, not from the PATH.
    const stoneBin = join(dirname(createRequire(import.meta.url).resolve('@stone-js/cli')), '..', 'bin', 'stone.mjs')

    expect(spawn).toHaveBeenCalledWith(execPath, [stoneBin, 'init', 'stone-app', '--yes'], { stdio: 'inherit', shell: false })
  })
})

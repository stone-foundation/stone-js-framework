// @vitest-environment node
import { join } from 'node:path'
import { loadConfigFromFile } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { assertBuilt, build, cleanup, createProject, start, stoneBin } from './helpers/mixedProject'

/**
 * `stone export vite` writes the Vite configuration the build uses into the application, so it can
 * be edited: from then on the build reads that file instead of the built-in one.
 *
 * It read the file from the CLI's `dist`, where it lived before the React build moved into this
 * package (#208), and died with `ENOENT` on every project. Nothing here is mocked: the CLI is the
 * real `stone` binary of this workspace, the project is a temporary one, and the exported file is
 * handed to Vite and to the build itself, since a file that is written and cannot be used is no export.
 *
 * It needs the packages built (`pnpm build`).
 */
describe.skipIf(process.platform === 'win32')('stone export vite', () => {
  beforeAll(assertBuilt)

  afterAll(cleanup)

  /** Run `stone export vite` in the project and wait for it to end. */
  const exportVite = async (dir: string): Promise<{ code: number | null, output: string }> => {
    const { child, output } = start([stoneBin, 'export', 'vite'], dir)
    const code = await new Promise<number | null>((resolve) => child.once('exit', resolve))

    return { code, output: output.join('') }
  }

  it('writes a Vite configuration that Vite can load', async () => {
    const dir = createProject()

    const { code, output } = await exportVite(dir)

    expect(code, output).toBe(0)
    expect(existsSync(join(dir, 'vite.config.ts'))).toBe(true)

    const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, join(dir, 'vite.config.ts'), dir)

    expect(loaded?.config.plugins?.length).toBeGreaterThan(0)
    expect(loaded?.config.build?.target).toBe('es2018')
    expect(loaded?.config.resolve?.conditions).toContain('browser')
  }, 60_000)

  it('writes a file the build then uses, and the application still builds', async () => {
    const dir = createProject()
    const { code, output } = await exportVite(dir)

    expect(code, output).toBe(0)
    expect(readFileSync(join(dir, 'vite.config.ts'), 'utf-8')).toContain('export {')

    await build(dir)

    expect(existsSync(join(dir, 'dist', 'index.html'))).toBe(true)
  }, 180_000)
})

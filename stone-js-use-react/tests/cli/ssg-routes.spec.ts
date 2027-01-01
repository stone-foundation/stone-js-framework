// @vitest-environment node
import { join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { assertBuilt, cleanup, createProject, freePort, start, stoneBin } from './helpers/mixedProject'

/**
 * `stone build -r ssg` pre-renders the pages the application declares, without being told which.
 *
 * The routes were read from the views only when the views were lazy. With `--lazy false` (or
 * `stone.builder.lazy: false`, which an application that declares itself in a `.tsx` file needs) nothing
 * read them, and a site of any size pre-rendered its home page alone, without a word about the rest.
 *
 * Nothing is mocked: the CLI is the real `stone` binary of this workspace, run on a temporary project, and
 * what is asserted is the folder it leaves.
 *
 * It needs the packages built (`pnpm build`).
 */
describe.skipIf(process.platform === 'win32')('stone build -r ssg, the routes it pre-renders', () => {
  beforeAll(assertBuilt)

  afterAll(cleanup)

  /** Build the project as static pages, and say what the build printed. */
  const buildStatic = async (dir: string, extra: string[]): Promise<string> => {
    const port = await freePort()
    const { child, output } = start([stoneBin, 'build', '-r', 'ssg', ...extra], dir, { PORT: String(port) })
    const code = await new Promise<number | null>((resolve) => child.once('exit', resolve))

    expect(code, output.join('')).toBe(0)

    return output.join('')
  }

  it.each([
    ['lazy views', ['--lazy', 'true']],
    ['eager views', ['--lazy', 'false']]
  ])('writes one page per route the views declare, with %s', async (_label, extra) => {
    const dir = createProject()

    await buildStatic(dir, extra)

    expect(readFileSync(join(dir, 'dist', 'index.html'), 'utf-8')).toContain('Home page')
    expect(existsSync(join(dir, 'dist', 'about', 'team', 'index.html'))).toBe(true)
    expect(readFileSync(join(dir, 'dist', 'about', 'team', 'index.html'), 'utf-8')).toContain('Team page')
  }, 240_000)
})

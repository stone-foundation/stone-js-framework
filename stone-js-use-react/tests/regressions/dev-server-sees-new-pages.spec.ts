// @vitest-environment node
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { startDevProject, type DevProject } from './dev-project'

/**
 * The modules the entry point of the development server lists, relative to the application folder.
 *
 * @param dev - The running project.
 * @param folder - The application folder, relative to the project.
 * @returns The paths of the modules the entry imports from that folder.
 */
const collected = async (dev: DevProject, folder: string): Promise<string[]> => {
  const entry = await (await fetch(dev.origin + '/index.ts')).text()
  return [...entry.matchAll(new RegExp(`"/@fs[^"]*?/${folder}/([^"]+)"`, 'g'))].map((match) => match[1])
}

/**
 * The development server of a React application, once the application has changed under it. The real
 * `runDevServer` over a real project: nothing is mocked, see `dev-project.ts`.
 */
describe('stone dev, once the application has changed under it', () => {
  let dev: DevProject

  beforeAll(async () => {
    dev = await startDevProject()
  }, 60_000)

  afterAll(async () => {
    await dev?.stop()
  })

  it('collects a page that is added to the application while it runs', async () => {
    // The entry point `stone dev` serves collects the application with `import.meta.glob('../app/...')`.
    // The folder is outside the Vite root (`.stone`), so nothing watched it for NEW files: the glob
    // kept the list it had at the start, and the new page was "not found" until `stone dev` restarted.
    expect(await collected(dev, 'app')).toEqual(['Application.ts'])

    mkdirSync(join(dev.project, 'app', 'pages'), { recursive: true })
    writeFileSync(join(dev.project, 'app', 'pages', 'ZzProbePage.ts'), 'export const page = 1\n', 'utf-8')

    await vi.waitFor(async () => { expect(await collected(dev, 'app')).toContain('pages/ZzProbePage.ts') }, { timeout: 4000, interval: 100 })
  }, 15_000)
})

describe('stone dev, over an application that is not under app/', () => {
  let dev: DevProject

  beforeAll(async () => {
    // `stone.builder.input.all` says where the application is, and the entry point globs that folder.
    dev = await startDevProject({ 'src/Application.ts': 'export const application = 1\n' }, 'src/**/*.ts')
  }, 60_000)

  afterAll(async () => {
    await dev?.stop()
  })

  it('collects a page that is added to the folder the application is configured to live in', async () => {
    expect(await collected(dev, 'src')).toEqual(['Application.ts'])

    mkdirSync(join(dev.project, 'src', 'pages'), { recursive: true })
    writeFileSync(join(dev.project, 'src', 'pages', 'ZzProbePage.ts'), 'export const page = 1\n', 'utf-8')

    await vi.waitFor(async () => { expect(await collected(dev, 'src')).toContain('pages/ZzProbePage.ts') }, { timeout: 4000, interval: 100 })
  }, 15_000)
})

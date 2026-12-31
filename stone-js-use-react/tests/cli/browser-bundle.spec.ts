// @vitest-environment node
import { join, posix } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { assertBuilt, build, cleanup, createProject } from './helpers/mixedProject'

/**
 * What a browser downloads to start the application must not hold the server renderer.
 *
 * `react-dom/server` is about 62 kB gzipped that no browser ever runs: a page is rendered to a string on
 * a server, and hydrated or mounted in the browser. It was imported statically by a module the browser
 * bundle shares with the server, so every application shipped it to every visitor, and a unit test of the
 * module could not see it: only what the bundler keeps, and what the page loads, shows it.
 *
 * This builds a real application and follows what its page loads: the entry script and everything that
 * script imports statically. A chunk loaded on demand is not part of that (a page that never calls it never
 * downloads it), which is the point of loading the renderer lazily.
 *
 * It needs the packages built (`pnpm build`).
 */

/** A name only the server renderer of React defines: whichever chunk holds it, holds `react-dom/server`. */
const SERVER_RENDERER = 'renderToReadableStream'

/** The files a bundle loads statically from one of its chunks: `import"./x.js"` and `from"./x.js"`, not `import("./x.js")`. */
const staticImports = (source: string): string[] => {
  return [...source.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)].map((match) => match[1])
}

/** Every file of a directory, recursively, as paths relative to it. */
const filesOf = (dir: string, prefix = ''): string[] => readdirSync(join(dir, prefix), { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? filesOf(dir, posix.join(prefix, entry.name)) : [posix.join(prefix, entry.name)])

describe.skipIf(process.platform === 'win32')('the bundle a browser loads to start the application', () => {
  beforeAll(assertBuilt)

  afterAll(cleanup)

  it('does not contain the server renderer of react-dom, though the server bundle does', async () => {
    const dir = createProject()

    await build(dir)

    const dist = join(dir, 'dist')
    const html = readFileSync(join(dist, 'index.html'), 'utf-8')
    const entries = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((match) => match[1])

    expect(entries.length, `index.html loads no script:\n${html}`).toBeGreaterThan(0)

    // The entry scripts, then whatever they import statically, each file read once.
    const loaded = new Set<string>()
    const queue = [...entries]

    while (queue.length > 0) {
      const file = queue.shift() as string

      if (loaded.has(file) || !existsSync(join(dist, file))) { continue }
      loaded.add(file)
      staticImports(readFileSync(join(dist, file), 'utf-8')).forEach((specifier) => queue.push(posix.join(posix.dirname(file), specifier)))
    }

    const holders = [...loaded].filter((file) => readFileSync(join(dist, file), 'utf-8').includes(SERVER_RENDERER))

    expect(holders, `loaded at start: ${[...loaded].join(', ')}`).toEqual([])

    // The marker means something: the server bundle, which is rendered to strings, has it.
    const server = filesOf(dist).filter((file) => /\.(mjs|js)$/.test(file) && !loaded.has(file))

    expect(server.some((file) => readFileSync(join(dist, file), 'utf-8').includes(SERVER_RENDERER))).toBe(true)
  }, 240_000)
})

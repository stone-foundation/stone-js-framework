// @vitest-environment node
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import {
  SECRET,
  assertBuilt,
  build,
  cleanup,
  createProject,
  eventually,
  freePort,
  get,
  isListening,
  sleep,
  start,
  stop,
  stoneBin,
  stylesheetOf
} from './helpers/mixedProject'

/**
 * One application that is a React app AND an API, built and run as a developer would.
 *
 * The pages come from `@UseReact()` and `@Browser()`, the routes from a `@Controller`, and the
 * server from `@NodeHttp()`. Nothing here is mocked: the CLI is the real `stone` binary of this
 * workspace, the application is a temporary project whose `node_modules` points at the workspace's
 * built packages, and what is asserted is what a browser would receive.
 *
 * What it guards, each one a defect that shipped with every unit test green:
 * - `stone dev` served the client only: the controller of the same application answered with the
 *   single page application's shell, and `POST` answered 404.
 * - The built server served its client assets from the working directory. Started from the project
 *   root (a container's `WORKDIR`), it served none of them and served the project instead.
 * - An application without `assets/css/index.css` was built with a `<link>` to the absolute path of
 *   that file on the disk of whoever ran the build.
 *
 * It needs the packages built (`pnpm build`), as the CLI test of `stone dev` does.
 */
describe.skipIf(process.platform === 'win32')('a mixed application: React pages and a controller', () => {
  beforeAll(assertBuilt)

  afterAll(cleanup)

  describe('stone build', () => {
    it('links the entry stylesheet by the URL the build gave it, never by a path on the disk', async () => {
      const dir = createProject()

      await build(dir)

      const html = readFileSync(join(dir, 'dist/index.html'), 'utf-8')
      const href = stylesheetOf(html)

      expect(href).toMatch(/^\/assets\/.+\.css$/)
      expect(existsSync(join(dir, 'dist', href as string))).toBe(true)
      expect(html).not.toContain(dir)
    }, 180_000)

    it('links no stylesheet, and names no directory of the build machine, when the application has none', async () => {
      const dir = createProject({ stylesheet: false })

      await build(dir)

      const html = readFileSync(join(dir, 'dist/index.html'), 'utf-8')
      const server = readFileSync(join(dir, 'dist/server.mjs'), 'utf-8')

      expect(stylesheetOf(html)).toBeUndefined()
      expect(html).not.toContain(dir)
      // The template is baked into the server too: it is the document every page is rendered into.
      expect(server).not.toMatch(new RegExp(`<link[^>]*href=\\\\?"${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    }, 180_000)

    it('builds a server that serves its client assets and its routes from any working directory', async () => {
      const dir = createProject()

      await build(dir)

      // The project root, not `dist/`: where a container's `WORKDIR` is, and where a developer is.
      const port = await freePort()
      const { child, output } = start([join(dir, 'dist/server.mjs')], dir, { PORT: String(port) })

      try {
        const page = await eventually('the built server to answer', async () => {
          return await get(port, '/').catch(() => undefined)
        })

        expect(page.status, output.join('')).toBe(200)
        expect(page.type).toContain('text/html')
        expect(page.body).toContain('Home page')

        const stylesheet = stylesheetOf(page.body) as string
        const script = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(page.body)?.[1] as string

        expect(stylesheet).toMatch(/^\/assets\//)
        expect(script).toMatch(/^\/assets\//)

        const css = await get(port, stylesheet)
        const js = await get(port, script)

        expect(css.status).toBe(200)
        expect(css.type).toContain('text/css')
        expect(js.status).toBe(200)
        expect(js.type).toMatch(/javascript/)
        expect((await get(port, '/favicon.svg')).status).toBe(200)

        const api = await get(port, '/tasks')

        expect(api.status).toBe(200)
        expect(api.type).toContain('application/json')
        expect(JSON.parse(api.body)).toEqual({ tasks: [{ id: 1 }] })

        // The project is not the document root: its files are not served.
        for (const path of ['/package.json', '/.env', '/app/tasks/TasksController.ts']) {
          const response = await get(port, path)

          expect(response.status, path).not.toBe(200)
          expect(response.body, path).not.toContain(SECRET)
          expect(response.body, path).not.toContain('"dependencies"')
        }
      } finally {
        await stop(child)
      }
    }, 180_000)
  })

  describe('stone dev', () => {
    it('serves the pages and the controller of the same application, and a change without restarting', async () => {
      const dir = createProject()
      const port = await freePort()
      const { child, output } = start([stoneBin, 'dev'], dir, { PORT: String(port) })

      try {
        const home = await eventually('the dev server to answer', async () => {
          if (child.exitCode !== null) { throw new Error(`stone dev exited with ${String(child.exitCode)}\n${output.join('')}`) }

          const response = await get(port, '/').catch(() => undefined)
          return response?.status === 200 ? response : undefined
        }).catch((error: unknown) => { throw new Error(`${String(error)}\n${output.join('')}`) })

        // A page, rendered by the application on the server and carrying Vite's client.
        expect(home.type).toContain('text/html')
        expect(home.body).toContain('Home page')
        expect(home.body).toContain('/@vite/client')

        // Served at any depth: the script is looked for from the root, not under `/about/`.
        const team = await get(port, '/about/team')

        expect(team.status).toBe(200)
        expect(team.body).toContain('Team page')
        expect(team.body).toMatch(/<script type="module" src="\/index\.ts">/)
        expect((await get(port, '/index.ts')).status).toBe(200)

        // The controller of the same application, over every method it declares.
        const list = await get(port, '/tasks')
        const created = await get(port, '/tasks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'x' })
        })

        expect(list.status).toBe(200)
        expect(list.type).toContain('application/json')
        expect(JSON.parse(list.body)).toEqual({ tasks: [{ id: 1 }] })
        expect(created.status).toBe(200)
        expect(JSON.parse(created.body)).toEqual({ created: true })

        // The files of `public/` are the client's; the project's own are not.
        expect((await get(port, '/favicon.svg')).status).toBe(200)

        for (const path of ['/package.json', '/.env']) {
          const response = await get(port, path)

          expect(response.status, path).not.toBe(200)
          expect(response.body, path).not.toContain(SECRET)
        }

        // A change to the server side is served without restarting `stone dev`. The watcher is set up
        // asynchronously and a change made before it is ready is not reported: a person is never that
        // fast, a test is, so the same change is made again, after a reload has had the time to run,
        // if it does not show.
        const controller = join(dir, 'app/tasks/TasksController.ts')
        const changed = readFileSync(controller, 'utf-8').replace('id: 1', 'id: 2')
        let reloaded: { status: number, type: string, body: string } | undefined
        const deadline = Date.now() + 60_000

        while (reloaded === undefined && Date.now() < deadline) {
          writeFileSync(controller, changed)

          const settled = Date.now() + 10_000
          while (reloaded === undefined && Date.now() < settled) {
            const response = await get(port, '/tasks').catch(() => undefined)
            reloaded = response?.body.includes('"id":2') === true ? response : undefined
            if (reloaded === undefined) { await sleep(250) }
          }
        }

        expect(reloaded?.body, output.join('')).toBeDefined()
        expect(JSON.parse(reloaded?.body as string)).toEqual({ tasks: [{ id: 2 }] })
      } finally {
        await stop(child)
      }

      await eventually('the port to be released', async () => (await isListening(port)) ? undefined : true, 10_000)
    }, 180_000)
  })
})

// @vitest-environment node
import http from 'node:http'
import { join, relative } from 'node:path'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import {
  assertBuilt,
  build,
  cleanup,
  createProject,
  eventually,
  freePort,
  get,
  start,
  stop,
  stylesheetOf
} from './helpers/mixedProject'

/**
 * The built server serves the client's files, and never its own.
 *
 * `stone build` writes the client and the server into the same folder, and the server serves that
 * folder (the kernel's static file middleware, rooted where the bundle is). So `dist/server.mjs`,
 * the chunks it loads and their source maps were downloadable from the application that runs them:
 * the source of the routes, the validation and everything bundled with them, to anyone who asked
 * for `/server.mjs`.
 *
 * Nothing is mocked: the real `stone` binary builds a mixed application, the built server is
 * started from the project root and from `dist/`, and every file of `dist/` is requested.
 */

/** Every file under a folder, as the URL path it would be served at. */
const filesUnder = (root: string, folder = root): string[] => {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name)

    return statSync(path).isDirectory() ? filesUnder(root, path) : [`/${relative(root, path).split('\\').join('/')}`]
  })
}

/** The server's own files, as the server build names them: the entry and the chunks it loads. */
const isServerFile = (path: string): boolean => /^\/(server\.mjs|assets\/server-[^/]+\.mjs)(\.map)?$/.test(path)

/** A path with a segment that starts with a dot: a hidden file, or one in a hidden folder. */
const isDotfile = (path: string): boolean => path.split('/').some((segment) => segment.startsWith('.'))

/** A request whose path is sent exactly as written: a client resolves `..` and `.` before it sends. */
const rawGet = async (port: number, path: string, headers: Record<string, string> = {}): Promise<{ status: number, body: Buffer }> => {
  return await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, headers }, (response) => {
      const chunks: Buffer[] = []

      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.once('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
}

/**
 * The application's own server entry, written the way the generated one is, choosing its static
 * root: a folder of the project, relative to wherever the process is started.
 */
const customServer = (root: string): string => `
import { stoneApp } from '@stone-js/core'

// @ts-ignore
const rawModules = import.meta.glob('%pattern%', { eager: true })
// @ts-ignore
const modules = Object.values(rawModules).flatMap(Object.values)

export const stone = await stoneApp({ modules })
  .configure({
    afterConfigure (blueprint) {
      blueprint.setIf('stone.adapter.printUrls', false)
      blueprint.set('stone.http.files.rootDir', process.cwd() + '${root}')
      // %blueprint%
    }
  })
  .run()
`

describe.skipIf(process.platform === 'win32')('the built server of a mixed application', () => {
  let dir: string
  let served: string[]
  let own: string[]

  beforeAll(async () => {
    assertBuilt()

    dir = createProject({
      files: {
        // Source maps for the client AND the server: the client's are the client's to serve.
        'stone.config.mjs': 'export default { vite: { build: { sourcemap: true } } }\n',
        'public/.secret': 'a dotfile of the project',
        'public/.well-known/security.txt': 'Contact: security@example.org\n'
      }
    })

    await build(dir)

    const files = filesUnder(join(dir, 'dist'))

    own = files.filter(isServerFile)
    served = files.filter((path) => !isServerFile(path) && !isDotfile(path))
  }, 180_000)

  afterAll(cleanup)

  it('has the server files this test is about, or it asserts nothing', () => {
    // The entry, at least one chunk, and their maps: if the build stops naming them this way, this
    // test has to be told, not left to pass on nothing.
    expect(own).toContain('/server.mjs')
    expect(own).toContain('/server.mjs.map')
    expect(own.some((path) => /^\/assets\/server-.+\.mjs$/.test(path))).toBe(true)
    expect(own.some((path) => /^\/assets\/server-.+\.mjs\.map$/.test(path))).toBe(true)
  })

  describe.each([
    ['the project root', (): string => dir],
    ['dist/', (): string => join(dir, 'dist')]
  ])('started from %s', (_name, cwd) => {
    let port: number
    let child: ReturnType<typeof start>['child']

    beforeAll(async () => {
      port = await freePort()
      const started = start([join(dir, 'dist/server.mjs')], cwd(), { PORT: String(port) })

      child = started.child
      await eventually('the built server to answer', async () => await get(port, '/').catch(() => undefined))
    }, 120_000)

    afterAll(async () => { await stop(child) })

    it('does not serve its own bundle: the entry, the chunks it loads, and their source maps', async () => {
      for (const path of own) {
        expect((await get(port, path)).status, path).toBe(404)
      }
    })

    it('does not serve it under another spelling of the same path', async () => {
      const chunk = own.find((path) => /^\/assets\/server-.+\.mjs$/.test(path)) as string
      const name = chunk.split('/').pop() as string
      const bytes = [readFileSync(join(dir, 'dist/server.mjs')), readFileSync(join(dir, 'dist', chunk)), readFileSync(join(dir, 'dist/server.mjs.map'))]

      for (const path of [
        '/./server.mjs',
        '/assets/../server.mjs',
        '//server.mjs',
        '/SERVER.MJS',
        '/Server.mjs.map',
        `/assets/./${name}`,
        `/ASSETS/${name.toUpperCase()}`
      ]) {
        // Whatever it answers (a 404, or the page when a client reads `//` as a host), it is not the file.
        for (const headers of [{}, { 'accept-encoding': 'br, gzip' }] as Array<Record<string, string>>) {
          const response = await rawGet(port, path, headers)

          expect(bytes.some((file) => response.body.equals(file)), `${path} ${JSON.stringify(headers)}`).toBe(false)
          expect(response.status === 200 && response.body.includes('export const indexHtmlTemplate'), path).toBe(false)
        }
      }
    })

    it('serves the page, its stylesheet and script, and the rest of what the client needs', async () => {
      const page = await get(port, '/')

      expect(page.status).toBe(200)
      expect(page.body).toContain('Home page')

      const stylesheet = stylesheetOf(page.body) as string
      const script = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(page.body)?.[1] as string

      expect((await get(port, stylesheet)).status).toBe(200)
      expect((await get(port, script)).status).toBe(200)

      // Every other file of the build, the client's source maps included, is still served.
      for (const path of served.filter((candidate) => candidate !== '/index.html')) {
        expect((await get(port, path)).status, path).toBe(200)
      }
    })

    it('still answers the routes of the same application', async () => {
      expect(JSON.parse((await get(port, '/tasks')).body)).toEqual({ tasks: [{ id: 1 }] })
    })

    it('does not serve dotfiles: they are not found, they do not fail', async () => {
      // A hidden file is refused whoever asks, and the refusal is a 404: not a 500 that comes with
      // the headers of the file it refused, which say that it exists.
      for (const path of ['/.secret', '/.well-known/security.txt']) {
        const response = await fetch(`http://127.0.0.1:${port}${path}`)

        expect(response.status, path).toBe(404)
        expect(response.headers.get('content-disposition'), path).toBeNull()
      }
    })

    it('does not serve what is not in dist: the project, its configuration and its environment', async () => {
      for (const path of ['/package.json', '/stone.config.mjs', '/.env', '/app/Application.ts', '/node_modules/react/package.json']) {
        const response = await get(port, path)

        expect(response.status, path).toBe(404)
        expect(response.body, path).not.toContain('a-secret-that-must-not-be-served')
      }
    })
  })

  it('keeps what the application sets: its own static root', async () => {
    const custom = createProject({
      files: { 'static/hello.txt': 'from the root the application chose', 'server.ts': customServer('/static') }
    })

    await build(custom)

    const port = await freePort()
    const { child } = start([join(custom, 'dist/server.mjs')], custom, { PORT: String(port) })

    try {
      await eventually('the built server to answer', async () => await get(port, '/').catch(() => undefined))

      expect(await get(port, '/hello.txt')).toMatchObject({ status: 200, body: 'from the root the application chose' })
      // The root is the application's: dist/ is not served, and the bundle is not either way.
      expect((await get(port, '/server.mjs')).status).toBe(404)
      expect((await get(port, '/index.html')).status).toBe(404)
    } finally {
      await stop(child)
    }
  }, 180_000)

  it('does not serve its bundle either when the application chose the project as its root', async () => {
    const custom = createProject({ files: { 'server.ts': customServer('') } })

    await build(custom)

    const files = filesUnder(join(custom, 'dist'))
    const chunk = files.find((path) => /^\/assets\/server-.+\.mjs$/.test(path)) as string
    const script = files.find((path) => /^\/assets\/index-.+\.js$/.test(path)) as string
    const port = await freePort()
    const { child } = start([join(custom, 'dist/server.mjs')], custom, { PORT: String(port) })

    try {
      await eventually('the built server to answer', async () => await get(port, '/').catch(() => undefined))

      // The application's choice is served: it said the project is the root.
      expect((await get(port, '/dist/index.html')).status).toBe(200)
      expect((await get(port, `/dist${script}`)).status).toBe(200)
      // The bundle is not, wherever the root puts it.
      for (const path of ['/dist/server.mjs', `/dist${chunk}`]) {
        expect((await get(port, path)).status, path).toBe(404)
      }
    } finally {
      await stop(child)
    }
  }, 180_000)
})

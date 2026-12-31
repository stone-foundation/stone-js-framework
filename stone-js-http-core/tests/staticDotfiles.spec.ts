import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { gzipSync, gunzipSync } from 'node:zlib'
import { IBlueprint, ILogger } from '@stone-js/core'
import { File } from '@stone-js/filesystem'
import { streamFile } from '../src/utils'
import { HttpMethods, StreamFileOptions } from '../src/declarations'
import { IncomingHttpEvent } from '../src/IncomingHttpEvent'
import { BinaryFileResponse } from '../src/BinaryFileResponse'
import { OutgoingHttpResponse } from '../src/OutgoingHttpResponse'
import { StaticFileMiddleware } from '../src/middleware/StaticFileMiddleware'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'

/**
 * Static files, when the directory they are served from has a dot in its path, and when the request
 * asks for a file that has one in its name.
 *
 * `send` refuses any path part that starts with a dot (`dotfiles: 'ignore'`, its default) and it
 * checks the whole path it is given. `streamFile` gave it the absolute path of the file, so an
 * application deployed under `/srv/.app/dist`, or built into `.output/public`, could not serve one
 * file: every request failed, with a 404 that was reported as a 500 (and, on the Node adapter, that
 * left the client waiting for the length of the file that was never sent). The protection exists for
 * the part of the path a client chooses, `/.env`, and not for the directory the application put its
 * files in.
 *
 * Real directories, the real middleware, the real `streamFile` and the real `send`, on a real Node
 * server on an ephemeral port. The handler of the server is what the Node adapter does with a file
 * response: status and headers from the response, then `streamFile`, and a 500 when it fails.
 */

const SECRET = 'SECRET=hunter2'
const SCRIPT = 'console.log("app");\n'.repeat(20)

const logger = { info: () => {}, debug: () => {}, warn: () => {}, error: () => {} } as unknown as ILogger

interface Answer {
  status: number
  headers: http.IncomingHttpHeaders
  body: Buffer
}

describe('static files and dotfiles, on a real server', () => {
  let base: string
  let server: http.Server | undefined

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'stone-dotfiles-'))
  })

  afterAll(() => {
    rmSync(base, { recursive: true, force: true })
  })

  afterEach(async () => {
    server?.closeAllConnections()
    await new Promise<void>((resolve) => { server === undefined ? resolve() : server.close(() => resolve()) })
    server = undefined
  })

  /** What a deployed build looks like, and what an application keeps next to it that it must not serve. */
  const layout = (relative: string): string => {
    const root = join(base, relative)

    mkdirSync(join(root, 'sub'), { recursive: true })
    mkdirSync(join(root, '.git'), { recursive: true })
    mkdirSync(join(root, '.well-known'), { recursive: true })
    writeFileSync(join(root, 'app.js'), SCRIPT)
    writeFileSync(join(root, 'app.js.gz'), gzipSync(SCRIPT))
    writeFileSync(join(root, 'sub', 'a.txt'), 'a')
    writeFileSync(join(root, 'sub', '.hidden'), 'hidden')
    writeFileSync(join(root, '.env'), SECRET)
    writeFileSync(join(root, '.env.gz'), gzipSync(SECRET))
    writeFileSync(join(root, '.git', 'config'), SECRET)
    writeFileSync(join(root, '.well-known', 'security.txt'), 'Contact: security@example.com')

    return root
  }

  /**
   * A Node server that answers with the static middleware, the way the Node adapter answers a file
   * response, and that answers 404 `next` when the middleware passes the request on.
   *
   * @returns The base URL.
   */
  const serve = async (root: string, settings: Record<string, unknown> = {}, download: Record<string, unknown> = {}): Promise<string> => {
    const blueprint = Config.create({ stone: { http: { files: { rootDir: root, download, ...settings } } } }) as unknown as IBlueprint
    const middleware = new StaticFileMiddleware({ blueprint, logger })

    server = http.createServer((request, response) => {
      const event = IncomingHttpEvent.create({
        ip: '127.0.0.1',
        source: {} as any,
        method: HttpMethods.GET,
        url: new URL(request.url ?? '/', 'http://localhost'),
        headers: request.headers as Record<string, string>
      })

      middleware
        .handle(event, async () => OutgoingHttpResponse.create({ statusCode: 404, content: 'next' }))
        .then(async (answer) => {
          response.statusCode = answer.statusCode ?? 200
          if (answer.headers !== undefined) { response.setHeaders(answer.headers) }

          if (answer instanceof BinaryFileResponse) {
            await streamFile(request, response, answer.file, blueprint.get<StreamFileOptions>('stone.http.files.download', {} as any))
          } else {
            response.end(String(answer.content))
          }
        })
        .catch((error: Error) => {
          response.removeHeader('Content-Length')
          response.statusCode = error.name === 'ForbiddenError' ? 403 : 500
          response.end(error.message)
        })
    })

    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
    return `http://127.0.0.1:${(server.address() as { port: number }).port}`
  }

  /** One request, the bytes exactly as they came back. */
  const get = async (url: string, headers: Record<string, string> = {}): Promise<Answer> => await new Promise((resolve, reject) => {
    const request = http.request(url, { method: 'GET', headers, agent: false, timeout: 2000 }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }))
    })

    request.on('timeout', () => request.destroy(new Error(`No answer to ${url}`)))
    request.on('error', reject)
    request.end()
  })

  describe.each([
    ['a plain directory', 'dist'],
    ['a directory under a dot folder', '.app/dist'],
    ['a build output folder', '.output/public'],
    ['a dot folder in the middle of the path', 'srv/.app/releases/current/dist'],
    ['several dot folders', '.a/.b/dist']
  ])('served from %s', (_label, relative) => {
    it('serves a file of the directory', async () => {
      // Measured before the fix: from every directory but the first, `GET /app.js` answered 500
      // (`send` reads the dot in the path of the directory as a dotfile requested by the client).
      const url = await serve(layout(relative))

      const answer = await get(`${url}/app.js`)

      expect(answer.status).toBe(200)
      expect(answer.headers['content-type']).toContain('text/javascript')
      expect(answer.body.toString()).toBe(SCRIPT)
    })

    it('serves a file of a sub directory', async () => {
      const url = await serve(layout(relative))

      const answer = await get(`${url}/sub/a.txt`)

      expect(answer.status).toBe(200)
      expect(answer.body.toString()).toBe('a')
    })

    it('serves the precompressed copy of a file, encoded', async () => {
      const url = await serve(layout(relative))

      const answer = await get(`${url}/app.js`, { 'accept-encoding': 'gzip' })

      expect(answer.status).toBe(200)
      expect(answer.headers['content-encoding']).toBe('gzip')
      expect(gunzipSync(answer.body).toString()).toBe(SCRIPT)
    })

    it.each([
      ['a dotfile of the root', '/.env'],
      ['a file of a dot folder', '/.git/config'],
      ['a dotfile of a sub directory', '/sub/.hidden'],
      ['a dotfile that has a compressed copy', '/.env'],
      ['a dotfile reached through a segment that cancels', '/sub/../.env'],
      ['a dot folder the application serves nothing from', '/.well-known/security.txt']
    ])('does not serve what the request names when it is %s', async (_what, path) => {
      // The protection of `send` stays on the part of the path the client chose: this is refused, as a
      // file that is not there is, and the request goes on to the rest of the application.
      const url = await serve(layout(relative))

      const answer = await get(`${url}${path}`, { 'accept-encoding': 'gzip' })

      expect(answer.status).toBe(404)
      expect(answer.body.toString()).toBe('next')
    })

    it('does not serve a dotfile whose dot is written as a percent escape either', async () => {
      const url = await serve(layout(relative))

      const answer = await get(`${url}/%2eenv`)

      expect(answer.status).toBe(404)
      expect(answer.body.toString()).not.toContain(SECRET)
    })

    it('serves a dotfile the application allows, and nothing else changes', async () => {
      const url = await serve(layout(relative), {}, { dotfiles: 'allow' })

      expect((await get(`${url}/.env`)).body.toString()).toBe(SECRET)
      expect((await get(`${url}/app.js`)).status).toBe(200)
    })

    it('answers 403 for a dotfile when the application asked for dotfiles to be denied', async () => {
      const url = await serve(layout(relative), {}, { dotfiles: 'deny' })

      const answer = await get(`${url}/.env`)

      expect(answer.status).toBe(403)
      expect(answer.body.toString()).not.toContain(SECRET)
      expect((await get(`${url}/app.js`)).status).toBe(200)
    })
  })

  it('still lets a request for a file that is not there go on to the application', async () => {
    const url = await serve(layout('.app/dist'))

    const answer = await get(`${url}/nope.js`)

    expect(answer.status).toBe(404)
    expect(answer.body.toString()).toBe('next')
  })

  describe('a file an application hands to the response, whatever the folder it keeps it in', () => {
    it('is streamed from a folder that starts with a dot', async () => {
      const folder = join(base, '.app', 'data')
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, 'report.txt'), 'the report')

      server = http.createServer((request, response) => {
        streamFile(request, response, File.create(join(folder, 'report.txt'), false), {} as any).catch((error: Error) => {
          response.statusCode = 500
          response.end(error.message)
        })
      })
      await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))

      const answer = await get(`http://127.0.0.1:${(server.address() as { port: number }).port}/anything`)

      expect(answer.status).toBe(200)
      expect(answer.body.toString()).toBe('the report')
    })
  })
})

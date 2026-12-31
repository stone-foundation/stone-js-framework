import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IBlueprint, ILogger } from '@stone-js/core'
import { IncomingHttpEvent } from '../../src/IncomingHttpEvent'
import { ForbiddenError } from '../../src/errors/ForbiddenError'
import { BinaryFileResponse } from '../../src/BinaryFileResponse'
import { StaticFileMiddleware } from '../../src/middleware/StaticFileMiddleware'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'

/**
 * Which files of the root the static file middleware serves, on a real folder: nothing in the file
 * system, the event or the response is mocked, so what is asserted is the decision a request gets.
 */
describe('StaticFileMiddleware: files that are never served', () => {
  const logger = { info: vi.fn(), debug: vi.fn(), error: vi.fn() } as unknown as ILogger
  const notFound = { isNotFound: () => true, content: 'next' }
  let root: string

  /** A blueprint that holds exactly what the test sets, and says the default for the rest. */
  const blueprintOf = (settings: Record<string, unknown> = {}): IBlueprint => ({
    get: (key: string, fallback?: unknown) => settings[key] ?? fallback
  }) as unknown as IBlueprint

  /** What the middleware does with a request: the file it serves, or `undefined` when it passes on. */
  const serve = async (path: string, settings: Record<string, unknown> = {}, headers: Record<string, string> = {}): Promise<string | undefined> => {
    const middleware = new StaticFileMiddleware({ blueprint: blueprintOf({ 'stone.http.files.rootDir': root, ...settings }), logger })
    const event = IncomingHttpEvent.create({ url: new URL(`http://localhost${path}`), ip: '127.0.0.1', source: {} as any, headers })
    const response = await middleware.handle(event, vi.fn(async () => notFound as any))

    return response instanceof BinaryFileResponse ? response.file.getPath() : undefined
  }

  const write = (file: string, content = 'content'): void => {
    mkdirSync(join(root, file, '..'), { recursive: true })
    writeFileSync(join(root, file), content)
  }

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'stone-static-')))

    write('index.html')
    write('server.mjs')
    write('server.mjs.map')
    write('assets/app-1.js')
    write('assets/server-vendor-1.mjs')
    write('assets/server-vendor-1.mjs.map')
    write('assets/server-status-1.svg')
    write('.env', 'SECRET=1')
    write('.git/config')
    write('.well-known/security.txt')
    write('deep/er/.hidden/file.txt')
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('serves what is not withheld', async () => {
    expect(await serve('/index.html')).toBe(join(root, 'index.html'))
    expect(await serve('/assets/app-1.js')).toBe(join(root, 'assets/app-1.js'))
    expect(await serve('/server.mjs')).toBe(join(root, 'server.mjs'))
  })

  it('does not serve a dotfile, in the root or anywhere under it, and passes the request on', async () => {
    for (const path of ['/.env', '/.git/config', '/.well-known/security.txt', '/deep/er/.hidden/file.txt']) {
      expect(await serve(path), path).toBeUndefined()
    }
  })

  it('serves a dotfile when the application allows dotfiles, the way its responses do', async () => {
    const settings = { 'stone.http.files.download': { dotfiles: 'allow' } }

    expect(await serve('/.well-known/security.txt', settings)).toBe(join(root, '.well-known/security.txt'))
    // `deny` is refused with a 403 and not passed on as a file that is not there (`staticDotfiles.spec.ts`
    // pins the 403 on a real server); the request is not served either way.
    await expect(serve('/.env', { 'stone.http.files.download': { dotfiles: 'deny' } })).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('does not serve a dotfile of a root that is itself inside a dot folder', async () => {
    write('.cache/site/page.html')
    const inner = join(root, '.cache/site')

    expect(await serve('/page.html', { 'stone.http.files.rootDir': inner })).toBe(join(inner, 'page.html'))
  })

  it('does not serve the files it is told to ignore, by path or by pattern, relative to the root', async () => {
    const settings = { 'stone.http.files.ignore': ['server.mjs*', 'assets/server-*.mjs*', 'assets/app-1.js'] }

    for (const path of ['/server.mjs', '/server.mjs.map', '/assets/server-vendor-1.mjs', '/assets/server-vendor-1.mjs.map', '/assets/app-1.js']) {
      expect(await serve(path, settings), path).toBeUndefined()
    }

    // What the patterns do not name is still served: a pattern is not a prefix.
    expect(await serve('/index.html', settings)).toBe(join(root, 'index.html'))
    expect(await serve('/assets/server-status-1.svg', settings)).toBe(join(root, 'assets/server-status-1.svg'))
  })

  it('reads an absolute pattern as it is, whatever the root is', async () => {
    const settings = { 'stone.http.files.ignore': [join(root, 'server.mjs*')], 'stone.http.files.rootDir': root }

    expect(await serve('/server.mjs.map', settings)).toBeUndefined()
    expect(await serve('/index.html', settings)).toBe(join(root, 'index.html'))
  })

  it('matches across folders with **, and only within a folder with *', async () => {
    write('a/b/c/secret.key')

    expect(await serve('/a/b/c/secret.key', { 'stone.http.files.ignore': ['**/*.key'] })).toBeUndefined()
    expect(await serve('/a/b/c/secret.key', { 'stone.http.files.ignore': ['*.key'] })).toBe(join(root, 'a/b/c/secret.key'))
  })

  it('takes the characters of a pattern that are not wildcards literally', async () => {
    write('a+b(1).txt')
    write('aab1.txt')

    expect(await serve('/a+b(1).txt', { 'stone.http.files.ignore': ['a+b(1).txt'] })).toBeUndefined()
    // `+` and `(` are not an expression: this pattern does not name `aab1.txt`.
    expect(await serve('/aab1.txt', { 'stone.http.files.ignore': ['a+b(1).txt'] })).toBe(join(root, 'aab1.txt'))
  })

  it('reads a backslash in a pattern as the separator it is on Windows', async () => {
    write('assets/server-1.mjs')

    expect(await serve('/assets/server-1.mjs', { 'stone.http.files.ignore': ['assets\\server-*.mjs'] })).toBeUndefined()
    expect(await serve('/assets/server-1.mjs', { 'stone.http.files.ignore': ['assets\\other-*.mjs'] })).toBe(join(root, 'assets/server-1.mjs'))
  })

  it('decides on the file the request resolved to, not on how the request spelled it', async () => {
    const settings = { 'stone.http.files.ignore': ['server.mjs*', 'assets/server-*.mjs*'] }

    for (const path of ['/./server.mjs', '/assets/../server.mjs', '//server.mjs', '/SERVER.MJS', '/Server.mjs.map', '/ASSETS/SERVER-VENDOR-1.MJS']) {
      expect(await serve(path, settings), path).not.toBe(join(root, 'server.mjs'))
      expect(await serve(path, settings), path).toBeUndefined()
    }
  })

  it('does not serve the compressed copy of a file it withholds, and passes the request on', async () => {
    write('server.mjs.br')
    write('assets/app-1.js.br')

    const settings = { 'stone.http.files.ignore': ['server.mjs*'] }
    const headers = { 'accept-encoding': 'br, gzip' }

    expect(await serve('/server.mjs', settings, headers)).toBeUndefined()
    expect(await serve('/server.mjs.br', settings, headers)).toBeUndefined()
    // A file that is served keeps its compressed copy.
    expect(await serve('/assets/app-1.js', settings, headers)).toBe(join(root, 'assets/app-1.js.br'))
  })
})

import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IBlueprint } from '@stone-js/core'
import { createHttpResponse, MetaStaticFileMiddleware } from '@stone-js/http-core'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

describe('static files whose names are written the way a browser writes them, on a real server', () => {
  let root: string
  let outside: string
  let app: RunningApp | undefined

  beforeAll(() => {
    const base = mkdtempSync(join(tmpdir(), 'stone-static-names-'))
    root = join(base, 'public')
    outside = join(base, 'secret.txt')

    mkdirSync(join(root, 'my folder'), { recursive: true })
    mkdirSync(join(root, '.hidden'), { recursive: true })
    writeFileSync(outside, 'outside the root')
    writeFileSync(join(root, 'my file.txt'), 'with a space')
    writeFileSync(join(root, 'café.txt'), 'with an accent')
    writeFileSync(join(root, '日本語.txt'), 'in japanese')
    writeFileSync(join(root, '100%.txt'), 'with a percent sign')
    writeFileSync(join(root, 'my folder', 'inside.txt'), 'in a folder with a space')
    writeFileSync(join(root, '.env'), 'SECRET=1')
    writeFileSync(join(root, '.hidden', 'a.txt'), 'in a hidden folder')
    writeFileSync(join(root, 'plain.txt'), 'plain')
    // Where `%2e%2e` or `..` would lead if they were followed.
    writeFileSync(join(base, 'public-secret.txt'), 'a sibling of the root, named like it')
  })

  afterAll(() => {
    rmSync(join(root, '..'), { recursive: true, force: true })
  })

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  const serve = async (extra: (blueprint: IBlueprint) => void = () => {}): Promise<string> => {
    app = await serveHandler(() => createHttpResponse('not a file', 404), {
      configure: (blueprint) => {
        blueprint.set('stone.http.files.rootDir', root).add('stone.kernel.middleware', [MetaStaticFileMiddleware])
        extra(blueprint)
      }
    })

    return app.url
  }

  /** A raw request target, because `http.request` rewrites some of what is sent here. */
  const fetchPath = async (url: string, path: string): Promise<{ status: number, text: string }> => {
    const { connect } = await import('node:net')
    const { port } = new URL(url)

    return await new Promise((resolve, reject) => {
      let raw = ''
      const socket = connect(Number(port), '127.0.0.1', () => { socket.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`) })
      socket.on('data', (chunk) => { raw += String(chunk) })
      socket.on('error', reject)
      socket.on('close', () => resolve({ status: Number(/^HTTP\/1\.1 (\d{3})/.exec(raw)?.[1]), text: raw.split('\r\n\r\n').slice(1).join('\r\n\r\n') }))
    })
  }

  it.each([
    ['a space', '/my%20file.txt', 'with a space'],
    ['an accented letter', '/caf%C3%A9.txt', 'with an accent'],
    ['characters of another script', '/%E6%97%A5%E6%9C%AC%E8%AA%9E.txt', 'in japanese'],
    ['a percent sign', '/100%25.txt', 'with a percent sign'],
    ['a folder with a space', '/my%20folder/inside.txt', 'in a folder with a space'],
    ['a plain name still', '/plain.txt', 'plain']
  ])('serves a file whose name has %s', async (_label, path, content) => {
    // Measured before the fix: every one of these but the last answered 404, because the path that was
    // joined to the root was the one the client wrote, with its `%20`, and no file is called that.
    const url = await serve()

    const { status, text } = await fetchPath(url, path)

    expect(status).toBe(200)
    expect(text).toBe(content)
  })

  it('does not serve a file that does not exist, whatever the way its name is written', async () => {
    const url = await serve()

    expect((await fetchPath(url, '/no%20such%20file.txt')).status).toBe(404)
  })

  it.each([
    ['a dot-dot segment', '/../secret.txt'],
    ['an encoded dot-dot', '/%2e%2e/secret.txt'],
    ['an encoded dot-dot and an encoded slash', '/%2e%2e%2fsecret.txt'],
    ['a dot-dot with an encoded slash', '/..%2fsecret.txt'],
    ['a double-encoded dot-dot', '/%252e%252e/secret.txt'],
    ['a backslash', '/..%5csecret.txt'],
    ['a dot-dot after a folder', '/my%20folder/../../secret.txt'],
    ['the sibling that shares the name of the root', '/../public-secret.txt'],
    ['an encoded sibling', '/%2e%2e/public-secret.txt']
  ])('never leaves the root, with %s', async (_label, path) => {
    const url = await serve()

    const { status, text } = await fetchPath(url, path)

    expect(text).not.toContain('outside the root')
    expect(text).not.toContain('a sibling of the root')
    expect([400, 404]).toContain(status)
  })

  it.each([
    ['a null byte', '/plain.txt%00.png'],
    ['a null byte before the extension', '/plain%00.txt'],
    ['a null byte in the middle of a folder name', '/my%20folder%00/inside.txt']
  ])('refuses %s', async (_label, path) => {
    const url = await serve()

    const { status, text } = await fetchPath(url, path)

    expect(text).not.toContain('plain')
    expect(text).not.toContain('inside')
    expect([400, 404]).toContain(status)
  })

  it.each([
    ['a dotfile', '/.env'],
    ['an encoded dotfile', '/%2eenv'],
    ['a file in a hidden folder', '/.hidden/a.txt'],
    ['a file in an encoded hidden folder', '/%2ehidden/a.txt']
  ])('still does not serve %s, however its name is written', async (_label, path) => {
    // The path is decoded once, before the dotfile rule reads it: an encoded dot is a dot.
    const url = await serve()

    const { status, text } = await fetchPath(url, path)

    expect(text).not.toContain('SECRET')
    expect(text).not.toContain('in a hidden folder')
    expect([400, 403, 404]).toContain(status)
  })

  it('serves a path that does not decode as text as nothing, and does not fail', async () => {
    const url = await serve()

    const { status } = await fetchPath(url, '/%E0%A4%A.txt')

    expect(status).toBeLessThan(500)
  })

  it('uses `send` for the encoded copy of a file whose name has a space, with its compressed sibling', async () => {
    writeFileSync(join(root, 'my file.txt.gz'), Buffer.from('1f8b08000000000000ff4bcbcf07000000ffff03007b0b6a8e04000000', 'hex'))
    const url = await serve()

    const response = await send(`${url}/my%20file.txt`, { headers: { 'accept-encoding': 'gzip' } })

    expect(response.status).toBe(200)
    expect(response.headers['content-encoding']).toBe('gzip')
  })
})

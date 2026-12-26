import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IBlueprint } from '@stone-js/core'
import { MetaStaticFileMiddleware } from '@stone-js/http-core'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

const SCRIPT = 'console.log("a script large enough to compress");\n'.repeat(40)
const STYLE = 'body { margin: 0; padding: 0; }\n'.repeat(40)

describe('precompressed static files, on a real server', () => {
  let directory: string
  let app: RunningApp | undefined

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'stone-static-'))

    writeFileSync(join(directory, 'app.js'), SCRIPT)
    writeFileSync(join(directory, 'app.js.gz'), gzipSync(SCRIPT))
    writeFileSync(join(directory, 'app.js.br'), brotliCompressSync(SCRIPT))
    writeFileSync(join(directory, 'site.css.gzip'), gzipSync(STYLE))
    writeFileSync(join(directory, 'site.css.brotli'), brotliCompressSync(STYLE))
    // Only the compressed copy exists: it is still what the request for `/only.css` gets.
    writeFileSync(join(directory, 'only.css.gz'), gzipSync(STYLE))
    // An archive somebody asks for by its own name.
    writeFileSync(join(directory, 'archive.gz'), gzipSync('the content of an archive'))
    writeFileSync(join(directory, 'plain.txt'), 'plain')
  })

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /**
   * An application that only serves static files, with the middleware installed the way an
   * application installs it, and a configuration step for whatever the test changes.
   */
  const serve = async (extra: (blueprint: IBlueprint) => void = () => {}): Promise<string> => {
    app = await serveHandler(() => 'not a file', {
      configure: (blueprint) => {
        blueprint.set('stone.http.files.rootDir', directory).add('stone.kernel.middleware', [MetaStaticFileMiddleware])
        extra(blueprint)
      }
    })

    return app.url
  }

  it('serves the gzip copy of a file as that file, encoded', async () => {
    // Measured: `GET /app.js` with `Accept-Encoding: gzip` answered the bytes of `app.js.gz` as
    // `Content-Type: application/gzip`, with no `Content-Encoding`. A browser got a script URL that
    // returned an archive.
    const url = await serve()

    const response = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'gzip' } })

    expect(response.status).toBe(200)
    expect(response.headers['content-encoding']).toBe('gzip')
    expect(response.headers['content-type']).toContain('text/javascript')
    expect(gunzipSync(response.body).toString()).toBe(SCRIPT)
  })

  it('serves the brotli copy as that file, encoded, with the type of the file under the extension', async () => {
    // Measured: the encoding was right and the type was `application/octet-stream`, because it was
    // read from `app.js.br`.
    const url = await serve()

    const response = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'br' } })

    expect(response.status).toBe(200)
    expect(response.headers['content-encoding']).toBe('br')
    expect(response.headers['content-type']).toContain('text/javascript')
    expect(brotliDecompressSync(response.body).toString()).toBe(SCRIPT)
  })

  it('names the file that was asked for, not the compressed copy, and says the answer depends on the encoding', async () => {
    const url = await serve()

    const response = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'gzip' } })

    expect(response.headers['content-disposition']).toBe('inline; filename="app.js"')
    expect(response.headers.vary).toContain('Accept-Encoding')
    expect(response.headers['content-length']).toBe(String(gzipSync(SCRIPT).length))
  })

  it.each([
    ['.gzip', 'gzip', 'site.css'],
    ['.brotli', 'br', 'site.css']
  ])('reads every extension of the key: %s is %s', async (_extension, encoding, name) => {
    const url = await serve()

    const response = await send(`${url}/${name}`, { headers: { 'accept-encoding': encoding } })

    expect(response.headers['content-encoding']).toBe(encoding)
    expect(response.headers['content-type']).toContain('text/css')
    expect((encoding === 'br' ? brotliDecompressSync : gunzipSync)(response.body).toString()).toBe(STYLE)
  })

  it('serves a compressed copy that has no uncompressed file next to it', async () => {
    const url = await serve()

    const response = await send(`${url}/only.css`, { headers: { 'accept-encoding': 'gzip' } })

    expect(response.status).toBe(200)
    expect(response.headers['content-encoding']).toBe('gzip')
    expect(response.headers['content-type']).toContain('text/css')
    expect(gunzipSync(response.body).toString()).toBe(STYLE)
  })

  it('prefers the first extension of the key that the client accepts', async () => {
    const url = await serve()

    const response = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'gzip, deflate, br' } })

    expect(response.headers['content-encoding']).toBe('br')
  })

  it('serves the file itself, unencoded, to a client that accepts no encoding', async () => {
    const url = await serve()

    const response = await send(`${url}/app.js`)

    expect(response.headers).not.toHaveProperty('content-encoding')
    expect(response.headers['content-type']).toContain('text/javascript')
    expect(response.body.toString()).toBe(SCRIPT)
  })

  it('serves an archive asked for by its own name as an archive, whatever the client accepts', async () => {
    // This is what the file is: asked for as `/archive.gz`, it is not the compressed copy of a file
    // that was asked for, so it is neither decoded nor labelled as anything but a gzip archive.
    const url = await serve()

    const plain = await send(`${url}/archive.gz`)
    const accepting = await send(`${url}/archive.gz`, { headers: { 'accept-encoding': 'gzip' } })

    for (const response of [plain, accepting]) {
      expect(response.status).toBe(200)
      expect(response.headers).not.toHaveProperty('content-encoding')
      expect(response.headers['content-type']).toContain('application/gzip')
      expect(gunzipSync(response.body).toString()).toBe('the content of an archive')
    }
  })

  it('uses what the key says: its extension, the Accept-Encoding it answers to, and the Content-Encoding it sends', async () => {
    // `defaultCompressionEncoding` maps the extension of a compressed copy to the encoding a client
    // has to accept for the copy to be served, and that same name is the `Content-Encoding` sent.
    writeFileSync(join(directory, 'app.js.zst'), 'not really zstd, the server never reads it')
    const url = await serve((blueprint) => blueprint.set('stone.http.files.defaultCompressionEncoding', { '.zst': 'zstd' }))

    const accepted = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'zstd' } })
    const other = await send(`${url}/app.js`, { headers: { 'accept-encoding': 'gzip' } })

    expect(accepted.headers['content-encoding']).toBe('zstd')
    expect(accepted.headers['content-type']).toContain('text/javascript')
    // `gzip` is no longer in the key, so the `.gz` copy is not looked for.
    expect(other.headers).not.toHaveProperty('content-encoding')
    expect(other.body.toString()).toBe(SCRIPT)
  })

  it('leaves a file that has no compressed copy alone', async () => {
    const url = await serve()

    const response = await send(`${url}/plain.txt`, { headers: { 'accept-encoding': 'gzip, br' } })

    expect(response.headers).not.toHaveProperty('content-encoding')
    expect(response.headers['content-type']).toContain('text/plain')
    expect(response.body.toString()).toBe('plain')
  })
})

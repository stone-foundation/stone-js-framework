import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { IBlueprint, ILogger } from '@stone-js/core'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { HttpMethods } from '../../src/declarations'
import { IncomingHttpEvent } from '../../src/IncomingHttpEvent'
import { BinaryFileResponse } from '../../src/BinaryFileResponse'
import { OutgoingHttpResponse } from '../../src/OutgoingHttpResponse'
import { StaticFileMiddleware } from '../../src/middleware/StaticFileMiddleware'

/**
 * The static file middleware on real files: a real directory, a real `File`, a real response. What
 * is read is the response the middleware returns, which is what the adapter writes to the socket.
 */
describe('StaticFileMiddleware, precompressed copies', () => {
  const logger = { info: () => {}, debug: () => {}, warn: () => {}, error: () => {} } as unknown as ILogger
  let directory: string

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'stone-static-core-'))

    writeFileSync(join(directory, 'app.js'), 'console.log("app")')
    writeFileSync(join(directory, 'app.js.gz'), 'gzip bytes')
    writeFileSync(join(directory, 'app.js.br'), 'brotli bytes')
    writeFileSync(join(directory, 'theme.css.gzip'), 'gzip bytes')
    writeFileSync(join(directory, 'theme.css.brotli'), 'brotli bytes')
    writeFileSync(join(directory, 'only.json.gz'), 'gzip bytes')
    writeFileSync(join(directory, 'archive.gz'), 'archive bytes')
    writeFileSync(join(directory, 'archive.tar.gz'), 'archive bytes')
    writeFileSync(join(directory, 'plain.txt'), 'plain')
  })

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  const serve = async (pathname: string, acceptEncoding?: string, settings: Record<string, unknown> = {}): Promise<BinaryFileResponse | OutgoingHttpResponse> => {
    const blueprint = Config.create({ stone: { http: { files: { rootDir: directory, ...settings } } } }) as unknown as IBlueprint
    const event = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.GET,
      url: new URL(`http://localhost${pathname}`),
      headers: acceptEncoding === undefined ? {} : { 'accept-encoding': acceptEncoding }
    })

    return await new StaticFileMiddleware({ blueprint, logger })
      .handle(event, async () => OutgoingHttpResponse.create({ statusCode: 404, content: 'next' }))
  }

  it('answers the request for a file with its gzip copy, encoded, and with the type of the file', async () => {
    const response = await serve('/app.js', 'gzip, deflate')

    expect(response).toBeInstanceOf(BinaryFileResponse)
    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, 'app.js.gz'))
    expect(response.getHeader('Content-Encoding')).toBe('gzip')
    expect(response.getHeader('Content-Type')).toMatch(/^text\/javascript(;|$)/)
    expect(response.getHeader('Content-Disposition')).toBe('inline; filename="app.js"')
    expect(response.getHeader('Vary')).toBe('Accept-Encoding')
  })

  it('answers with the brotli copy, encoded, with the type of the file', async () => {
    const response = await serve('/app.js', 'br')

    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, 'app.js.br'))
    expect(response.getHeader('Content-Encoding')).toBe('br')
    expect(response.getHeader('Content-Type')).toMatch(/^text\/javascript(;|$)/)
  })

  it.each([
    ['theme.css', 'gzip', 'theme.css.gzip'],
    ['theme.css', 'br', 'theme.css.brotli'],
    ['only.json', 'gzip', 'only.json.gz']
  ])('answers %s for a client that accepts %s with %s', async (name, encoding, copy) => {
    const response = await serve(`/${name}`, encoding)

    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, copy))
    expect(response.getHeader('Content-Encoding')).toBe(encoding)
    expect(response.getHeader('Content-Type')).toMatch(/^(text\/css|application\/json)(;|$)/)
  })

  it('takes the Content-Encoding from the key, so a copy under another extension is labelled as the key says', async () => {
    writeFileSync(join(directory, 'app.js.zst'), 'zstd bytes')

    const response = await serve('/app.js', 'zstd', { defaultCompressionEncoding: { '.zst': 'zstd' } })

    expect(response.getHeader('Content-Encoding')).toBe('zstd')
    expect(response.getHeader('Content-Type')).toMatch(/^text\/javascript(;|$)/)
  })

  it('answers a client that accepts none of the copies with the file itself', async () => {
    const response = await serve('/app.js', 'identity')

    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, 'app.js'))
    expect(response.hasHeader('Content-Encoding')).toBe(false)
    expect(response.hasHeader('Vary')).toBe(false)
    expect(response.getHeader('Content-Type')).toMatch(/^text\/javascript(;|$)/)
  })

  it('answers an archive asked for by its own name as an archive', async () => {
    const response = await serve('/archive.tar.gz', 'gzip')

    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, 'archive.tar.gz'))
    expect(response.hasHeader('Content-Encoding')).toBe(false)
    expect(response.getHeader('Content-Type')).toMatch(/^application\/gzip(;|$)/)
  })

  it('still labels a brotli file asked for by its own name, as it always did', async () => {
    const response = await serve('/app.js.br')

    expect((response as BinaryFileResponse).file.getPath()).toBe(join(directory, 'app.js.br'))
    expect(response.getHeader('Content-Encoding')).toBe('br')
  })

  it('uses a default key that labels gzip as gzip, when the application configured none', async () => {
    const response = await serve('/only.json', 'gzip')

    expect(response.getHeader('Content-Encoding')).toBe('gzip')
  })

  it('passes a request for no file on to the next middleware', async () => {
    const response = await serve('/missing.js', 'gzip')

    expect(response.statusCode).toBe(404)
    expect(response.content).toBe('next')
  })
})

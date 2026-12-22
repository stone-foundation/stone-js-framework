// @vitest-environment node
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { ILogger } from '@stone-js/core'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { BinaryFileResponse, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { MetaSSRStaticFileMiddleware, SSRStaticFileMiddleware } from '../../src/server/middleware/SSRStaticFileMiddleware'

/**
 * The real static file middleware, real files on disk, real events and responses. The only thing
 * stood in for is the working directory, because that is the thing under test.
 */
describe('SSRStaticFileMiddleware', () => {
  const logger = { info: () => {}, debug: () => {}, warn: () => {}, error: () => {} } as unknown as ILogger
  let directory: string
  let staticRoot: string
  let workingDirectory: string

  const eventFor = (path: string): IncomingHttpEvent =>
    IncomingHttpEvent.create({ source: {} as any, ip: '127.0.0.1', url: new URL(path, 'http://localhost') })

  const notFound = (): OutgoingHttpResponse => OutgoingHttpResponse.create({ statusCode: 404 })

  const middlewareFor = (config: Record<string, unknown>): SSRStaticFileMiddleware =>
    new SSRStaticFileMiddleware({ blueprint: Config.create(config as any), logger } as any)

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'stone-ssr-static-unit-'))
    staticRoot = join(directory, 'dist')
    workingDirectory = join(directory, 'project')

    mkdirSync(join(staticRoot, 'assets'), { recursive: true })
    mkdirSync(workingDirectory)
    writeFileSync(join(staticRoot, 'assets/app.js'), 'console.log("app")')
    writeFileSync(join(workingDirectory, 'package.json'), '{"name":"CANARY"}')
    writeFileSync(join(workingDirectory, 'secrets.txt'), 'CANARY')

    // The server was started from the project, which is the situation that used to serve it.
    vi.spyOn(process, 'cwd').mockReturnValue(workingDirectory)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(directory, { recursive: true, force: true })
  })

  it('serves a file from the configured static root', async () => {
    const middleware = middlewareFor({ stone: { http: { files: { rootDir: staticRoot } } } })
    const next = vi.fn(async () => notFound())

    const response = await middleware.handle(eventFor('/assets/app.js'), next)

    expect(response).toBeInstanceOf(BinaryFileResponse)
    expect((response as BinaryFileResponse).file.getPath()).toBe(join(staticRoot, 'assets/app.js'))
    expect(next).not.toHaveBeenCalled()
  })

  it('passes the request on when the file is not in the static root', async () => {
    const middleware = middlewareFor({ stone: { http: { files: { rootDir: staticRoot } } } })
    const missing = notFound()

    // A file of the working directory, asked for by the same path: not served, because it is not the root.
    expect(await middleware.handle(eventFor('/package.json'), async () => missing)).toBe(missing)
    expect(await middleware.handle(eventFor('/assets/missing.js'), async () => missing)).toBe(missing)
  })

  it('never serves the working directory when no static root is configured', async () => {
    const middleware = middlewareFor({})
    const next = vi.fn(async () => notFound())

    for (const path of ['/package.json', '/secrets.txt']) {
      const response = await middleware.handle(eventFor(path), next)

      expect(response).not.toBeInstanceOf(BinaryFileResponse)
      expect(response.statusCode).toBe(404)
    }

    expect(next).toHaveBeenCalledTimes(2)
  })

  it('treats an empty static root as none rather than as the working directory', async () => {
    const middleware = middlewareFor({ stone: { http: { files: { rootDir: '' } } } })
    const response = await middleware.handle(eventFor('/package.json'), async () => notFound())

    expect(response).not.toBeInstanceOf(BinaryFileResponse)
    expect(response.statusCode).toBe(404)
  })

  it('lets an application choose any directory, the working directory included', async () => {
    const middleware = middlewareFor({ stone: { http: { files: { rootDir: workingDirectory } } } })

    const response = await middleware.handle(eventFor('/package.json'), async () => notFound())

    expect(response).toBeInstanceOf(BinaryFileResponse)
  })

  it('is registered as a global middleware class', () => {
    expect(MetaSSRStaticFileMiddleware).toEqual({ module: SSRStaticFileMiddleware, isClass: true, global: true })
  })
})

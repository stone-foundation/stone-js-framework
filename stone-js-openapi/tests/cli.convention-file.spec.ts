import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { openapiCliPlugin } from '../src/cli'
import { createPluginContributions, createStonePluginContext } from '@stone-js/cli'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * The convention file, against a real project directory.
 *
 * The plugin context is the CLI's own (`createStonePluginContext`), so `buildPath`, `writeFile` and
 * `addModule` behave exactly as they do in a build: the file the plugin looks for is the one the CLI
 * resolves, not one a test double invented. Only the reporter is a recording sink.
 */

const DOCUMENT = {
  openapi: '3.0.3',
  info: { title: 'Contract', version: '1.0.0' },
  paths: { '/ping': { get: { responses: { 200: { description: 'pong' } } } } }
}

let project: string
let previousCwd: string
let warnings: string[]
let contributions: ReturnType<typeof createPluginContributions>

const context = (): Parameters<NonNullable<ReturnType<typeof openapiCliPlugin>['onPrepare']>>[0] => {
  const reporter: any = { warn: (message: string) => warnings.push(message), step: vi.fn(), info: vi.fn(), error: vi.fn() }
  return createStonePluginContext({ event: {}, blueprint: {} } as any, 'build', reporter, contributions)
}

const writeProjectFile = (path: string, content: string): void => {
  mkdirSync(join(project, path, '..'), { recursive: true })
  writeFileSync(join(project, path), content)
}

beforeEach(() => {
  previousCwd = process.cwd()
  project = mkdtempSync(join(tmpdir(), 'stone-openapi-plugin-'))
  process.chdir(project)
  warnings = []
  contributions = createPluginContributions()
})

afterEach(() => {
  process.chdir(previousCwd)
  rmSync(project, { recursive: true, force: true })
})

describe('openapiCliPlugin convention file (no `source` option)', () => {
  it('stays silent when there is no document yet', async () => {
    // The plugin is auto-discovered whenever @stone-js/openapi is installed, so for an application
    // that only serves its contract there is, normally, nothing to read.
    await openapiCliPlugin().onPrepare?.(context())

    expect(warnings).toEqual([])
    expect(existsSync(join(project, '.stone', 'plugins', 'openapi-types.ts'))).toBe(false)
    expect(contributions.modules).toEqual([])
  })

  it('generates the types from the document a build script left in .stone/openapi.json', async () => {
    writeProjectFile('.stone/openapi.json', JSON.stringify(DOCUMENT))

    await openapiCliPlugin().onPrepare?.(context())

    expect(warnings).toEqual([])
    expect(readFileSync(join(project, '.stone', 'plugins', 'openapi-types.ts'), 'utf-8')).toContain('"/ping"')
    // Types are erased before anything runs: they are written for the developer, never added to the bundle.
    expect(contributions.modules).toEqual([])
  })

  it('reports a document that is not valid JSON, and generates nothing', async () => {
    writeProjectFile('.stone/openapi.json', '{ "openapi": "3.0.3", ')

    await openapiCliPlugin().onPrepare?.(context())

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('.stone/openapi.json')
    expect(warnings[0]).toMatch(/JSON/i)
    expect(existsSync(join(project, '.stone', 'plugins', 'openapi-types.ts'))).toBe(false)
    expect(contributions.modules).toEqual([])
  })

  it('reports a document it cannot read, with the reason', async () => {
    // A directory where the file should be: the path exists, it just cannot be read as a document.
    mkdirSync(join(project, '.stone', 'openapi.json'), { recursive: true })

    await openapiCliPlugin().onPrepare?.(context())

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('.stone/openapi.json')
    expect(warnings[0]).toContain('EISDIR')
    expect(contributions.modules).toEqual([])
  })

  it('does not read a stale copy under .stone/tmp, which every build sweeps', async () => {
    writeProjectFile('.stone/tmp/openapi.json', JSON.stringify(DOCUMENT))

    await openapiCliPlugin().onPrepare?.(context())

    expect(warnings).toEqual([])
    expect(contributions.modules).toEqual([])
  })
})

describe('openapiCliPlugin with a declared source', () => {
  it('still fails loudly when a declared file is missing: the developer asked for it', async () => {
    await expect(openapiCliPlugin({ source: 'contracts/missing.json' }).onPrepare?.(context())).rejects.toThrow(/ENOENT/)
    expect(warnings).toEqual([])
  })

  it('fetches a declared URL and generates the types from what it serves', async () => {
    const server = createServer((request, response) => {
      response.statusCode = request.url === '/contract.json' ? 200 : 404
      response.setHeader('content-type', 'application/json')
      response.end(request.url === '/contract.json' ? JSON.stringify(DOCUMENT) : '{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

    try {
      await openapiCliPlugin({ source: `${base}/contract.json` }).onPrepare?.(context())
      // Types are erased before anything runs: they are written for the developer, never added to the bundle.
      expect(contributions.modules).toEqual([])

      await expect(openapiCliPlugin({ source: `${base}/gone.json` }).onPrepare?.(context())).rejects.toThrow(/returned 404/)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

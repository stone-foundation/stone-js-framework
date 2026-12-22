import {
  dirPath,
  appPath,
  distPath,
  tmpPath,
  basePath,
  buildPath,
  getFileHash,
  importModule,
  appModuleFiles,
  nodeModulesPath,
  DEFAULT_APP_MODULES_PATTERN
} from '../src/utils'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { isAbsolute, join, relative } from 'node:path'
import { writeFileSync, rmSync, mkdtempSync } from 'node:fs'

describe('Path Utilities', () => {
  it('should resolve basePath correctly', () => {
    expect(basePath('test')).toBe(join(process.cwd(), 'test'))
  })

  it('should resolve dirPath correctly', () => {
    expect(dirPath('test')).toBeDefined()
  })

  it('should resolve tmpPath correctly', () => {
    expect(tmpPath('file.tmp')).toBe(join(tmpPath(), 'file.tmp'))
  })

  it('should resolve buildPath correctly', () => {
    expect(buildPath('config')).toBe(join(process.cwd(), '.stone', 'config'))
  })

  it('should resolve distPath correctly', () => {
    expect(distPath('index.js')).toBe(join(process.cwd(), 'dist', 'index.js'))
  })

  it('should resolve appPath correctly', () => {
    expect(appPath('controller')).toBe(join(process.cwd(), 'app', 'controller'))
  })

  it('should resolve nodeModulesPath correctly', () => {
    expect(nodeModulesPath('stone-js')).toBe(join(process.cwd(), 'node_modules', 'stone-js'))
  })

  it('should return correct file hash', () => {
    const testFilePath = tmpPath('stonejs_test.txt')
    writeFileSync(testFilePath, 'stonejs testing content')
    expect(getFileHash(testFilePath)).toBe('64389e3fd63da1edd03d411e69481c3a2a04195d010829b7e0d241edf8de5555')
    rmSync(testFilePath)
  })

  it('should return undefined for missing import', async () => {
    const result = await importModule('non-existent-module.js')
    expect(result).toBeUndefined()
  })
})

describe('importModule', () => {
  // Real files, imported by a real loader: a mock of `import()` could not tell "the file is not
  // there" from "the file is there and broken", which is exactly the difference under test.
  let dir: string
  const at = (name: string): string => relative(process.cwd(), join(dir, name))
  const write = (name: string, source: string): string => {
    writeFileSync(join(dir, name), source)
    return at(name)
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'stone-import-module-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('imports a module that exists', async () => {
    const path = write('config.mjs', 'export const answer = 42')

    expect(await importModule<{ answer: number }>(path)).toMatchObject({ answer: 42 })
  })

  it('returns undefined when the module is not there', async () => {
    expect(await importModule(at('absent.mjs'))).toBeUndefined()
  })

  it('reports a module that does not parse', async () => {
    const path = write('broken.mjs', 'export const = ;')

    await expect(importModule(path)).rejects.toThrow('Unexpected token')
  })

  it('reports a module that throws while it is evaluated', async () => {
    const path = write('throws.mjs', 'throw new Error("stone-config-exploded")')

    await expect(importModule(path)).rejects.toThrow('stone-config-exploded')
  })

  it('reports a module that imports something missing, naming what is missing', async () => {
    // Node answers this one with the same ERR_MODULE_NOT_FOUND code as a missing file: only the
    // path tells them apart.
    const path = write('imports-absent.mjs', 'import "./absent-dependency.mjs"\nexport const answer = 1')

    await expect(importModule(path)).rejects.toThrow('absent-dependency.mjs')
  })

  it('reports a module whose dependency does not parse', async () => {
    write('dependency.mjs', 'export const = ;')
    const path = write('imports-broken.mjs', 'import "./dependency.mjs"')

    await expect(importModule(path)).rejects.toThrow('Unexpected token')
  })
})

describe('importModule under the Node loader', () => {
  // Vitest loads modules through its own transform, which neither raises Node's error classes nor
  // reads a file URL the way Node does. What Node itself does with these paths is what a command
  // line tool gets, so they are run by Node, against the built package.
  let dir: string
  const builtPackage = pathToFileURL(join(process.cwd(), 'dist', 'index.js')).href

  const importedByNode = (name: string): { status: 'imported' | 'undefined' | 'threw', error?: string, code?: string, message?: string, answer?: number } => {
    const script = `
      import { importModule } from ${JSON.stringify(builtPackage)}
      try {
        const module = await importModule(${JSON.stringify(name)})
        console.log(JSON.stringify(module === undefined ? { status: 'undefined' } : { status: 'imported', answer: module.answer }))
      } catch (error) {
        console.log(JSON.stringify({ status: 'threw', error: error.constructor.name, code: error.code, message: error.message }))
      }
    `
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, encoding: 'utf8' }))
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'stone-import-module-node-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('raises a SyntaxError for a module that does not parse', () => {
    writeFileSync(join(dir, 'broken.mjs'), 'export const = ;')

    expect(importedByNode('broken.mjs')).toMatchObject({ status: 'threw', error: 'SyntaxError' })
  })

  it('raises ERR_MODULE_NOT_FOUND naming the import that is missing, for a module that exists', () => {
    writeFileSync(join(dir, 'imports-absent.mjs'), 'import "./absent-dependency.mjs"')

    expect(importedByNode('imports-absent.mjs')).toMatchObject({
      status: 'threw',
      code: 'ERR_MODULE_NOT_FOUND',
      message: expect.stringContaining('absent-dependency.mjs')
    })
  })

  it('is silent only about a module that is not there', () => {
    expect(importedByNode('absent.mjs')).toEqual({ status: 'undefined' })
  })

  it('imports a module whose path has characters a URL would read as syntax', () => {
    // `#` and `?` start a fragment or a query when a path is spliced into a URL as text.
    writeFileSync(join(dir, 'what? #1 & 100%.mjs'), 'export const answer = 42')

    expect(importedByNode('what? #1 & 100%.mjs')).toEqual({ status: 'imported', answer: 42 })
  })
})

describe('appModuleFiles', () => {
  // The shared definition of "the app's source files": the CLI decides how to build from it, and
  // `@stone-js/testing` decides what to boot from it. A test suite booting a different set than the
  // build ships is the failure this exists to prevent, so it is worth pinning.
  it('lists matching files, absolute and sorted', () => {
    const files = appModuleFiles({ pattern: 'tests/**/*.spec.ts' })

    expect(files.length).toBeGreaterThan(0)
    expect(files.every((file) => isAbsolute(file))).toBe(true)
    expect([...files]).toEqual([...files].sort((a, b) => a.localeCompare(b)))
  })

  it('accepts an absolute pattern as given', () => {
    const absolute = join(process.cwd(), 'tests/**/*.spec.ts')

    expect(appModuleFiles({ pattern: absolute })).toEqual(appModuleFiles({ pattern: 'tests/**/*.spec.ts' }))
  })

  it('defaults to the app directory', () => {
    // No `app/` in this package, so the default finds nothing rather than throwing.
    expect(appModuleFiles()).toEqual([])
    expect(DEFAULT_APP_MODULES_PATTERN).toBe('app/**/*.{ts,tsx,js,jsx,mjsx}')
  })
})

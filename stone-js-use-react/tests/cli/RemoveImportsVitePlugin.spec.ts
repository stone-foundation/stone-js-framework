// @vitest-environment node
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { removeImportsVitePlugin } from '../../src/cli/RemoveImportsVitePlugin'

const mockFileContent = `
import { Something, Another as Renamed, Module } from 'to-remove'
import NotRemoved from 'keep-it'

// Must not be removed
// @Test()

@Something()
class Test {
  constructor () {
    const a = new Something()
    const b = Renamed.create()
    if (b === Renamed) {}
    import('to-remove').then(() => {})
  }
}
`

describe('removeImportsVitePlugin', () => {
  let plugin: any
  let folder: string

  /**
   * Write a file of the application the plugin is asked to load.
   *
   * @param name - The file name.
   * @param content - The file content.
   * @returns The absolute path of the file.
   */
  const write = (name: string, content: string): string => {
    const path = join(folder, name)
    writeFileSync(path, content, 'utf-8')
    return path
  }

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'stone-remove-imports-'))
    plugin = removeImportsVitePlugin(['to-remove'])
    plugin.addWatchFile = vi.fn()
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  it('should return undefined for irrelevant files', () => {
    const result = plugin.load?.call({} as any, '\0/test.js')
    expect(result).toBeUndefined()

    const result2 = plugin.load?.call({} as any, 'some/path/OtherFile.css')
    expect(result2).toBeUndefined()

    const result3 = plugin.load?.call({} as any, 'node_modules/test.js')
    expect(result3).toBeUndefined()
  })

  it('should leave the address of a file that does not exist to Vite, instead of throwing ENOENT', () => {
    // `load` runs for every address the dev server is asked for: `/nonexistent.js` is one, and the
    // read of a file that is not there used to be a 500.
    const ctx = { addWatchFile: vi.fn() }

    for (const name of ['nonexistent.js', 'nope.tsx', 'y.mjs', 'missing.ts', 'a.jsx', 'b.mjsx']) {
      expect(plugin.load.call(ctx, join(folder, name))).toBeUndefined()
    }

    expect(ctx.addWatchFile).not.toHaveBeenCalled()
  })

  it('should process and transform relevant files', () => {
    const result = plugin.load(write('fake.ts', mockFileContent))

    expect(result.code).not.toContain('Something()')
    expect(result.code).not.toContain('import(\'to-remove\')')
    expect(result.code).toContain('{}')
    expect(result.map).toBeNull()
  })

  it('should skip if no matching imports found', () => {
    const ctx = {
      addWatchFile: vi.fn()
    }

    const result = plugin.load?.call(ctx, write('noMatch.mjsx', 'const x = 1;'))

    expect(result).toBeUndefined()
    expect(ctx.addWatchFile).not.toHaveBeenCalled()
  })

  it('should support RegExp module matchers', () => {
    const path = write('test.ts', `
      import Http from '@stone-js/http-core'
      const x = Http.Response()
    `)

    const pluginWithRegex: any = removeImportsVitePlugin([/@stone-js\/http-core/])

    const ctx = { addWatchFile: vi.fn() }
    const result = pluginWithRegex.load?.call(ctx, path)

    expect(result.code).not.toContain('Http')
    expect(result.code).toContain('{}')
  })
})

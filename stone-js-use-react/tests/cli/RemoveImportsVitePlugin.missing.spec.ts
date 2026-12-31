// @vitest-environment node
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { removeImportsVitePlugin } from '../../src/cli/RemoveImportsVitePlugin'

// No mock of `node:fs` here: the files are real, because what is tested is what the plugin does with
// an address that is not a file.
describe('removeImportsVitePlugin, addresses that are not files', () => {
  let plugin: any
  let folder: string

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'stone-remove-imports-'))
    plugin = removeImportsVitePlugin(['to-remove'])
    plugin.addWatchFile = vi.fn()
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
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

  it('should still rewrite a file that exists', () => {
    const path = join(folder, 'page.ts')
    writeFileSync(path, "import { Something } from 'to-remove'\nexport const a = Something.create()\n", 'utf-8')

    const result = plugin.load.call({ addWatchFile: vi.fn() }, path)

    expect(result.code).not.toContain('to-remove')
    expect(result.map).toBeNull()
  })
})

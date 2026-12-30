// @vitest-environment node
import { build } from 'vite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { removeImportsVitePlugin } from '../../src/cli/RemoveImportsVitePlugin'

/**
 * The plugin's output goes to a real bundler. Nothing here is mocked: a project is written to disk,
 * built with Vite as the browser build builds it, and the bundle is run. `to-remove` is not
 * installed, so a surviving import of it fails the build, and a surviving use of what it exported
 * fails the run.
 */
describe('removeImportsVitePlugin, in a real bundle', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'stone-remove-imports-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const bundle = async (files: Record<string, string>, modules: Array<string | RegExp> = ['to-remove']): Promise<{ code: string, exports: any }> => {
    for (const [name, source] of Object.entries(files)) writeFileSync(join(root, name), source)

    const output: any = await build({
      root,
      logLevel: 'silent',
      configFile: false,
      plugins: [removeImportsVitePlugin(modules)],
      build: { write: false, minify: false, lib: { entry: join(root, 'entry.ts'), formats: ['es'], fileName: 'out' } }
    })

    const code: string = (Array.isArray(output) ? output[0] : output).output[0].code
    const file = join(root, 'out.mjs')
    writeFileSync(file, code)

    return { code, exports: await import(pathToFileURL(file).href) }
  }

  it('builds and runs a file that uses every form of import of a removed module', async () => {
    const { code, exports } = await bundle({
      'entry.ts': [
        'import * as All from \'to-remove\'',
        'import { Another as Renamed } from \'to-remove\'',
        'import Default, { A as B } from \'to-remove\'',
        'import \'to-remove\'',
        'import type { T } from \'to-remove\'',
        'import { keep } from \'./keep\'',
        '',
        'export const used = (): string[] => {',
        '  const t: T | undefined = undefined',
        '  return [',
        '    typeof All.method(keep(1, (2))),',
        '    typeof Renamed.create(),',
        '    typeof new Renamed(),',
        '    typeof Default.go(),',
        '    typeof B.go(keep(keep(3))),',
        '    String(t)',
        '  ]',
        '}',
        '',
        'export const lazy = (): unknown => import(\'to-remove\').then(m => m.x).catch((e: Error) => e.message)',
        'export const awaited = async (): Promise<unknown> => await import(\'to-remove\').then(m => run(m.go(1), (2)), (e) => handle(e(0)))',
        'declare function run (...args: unknown[]): unknown',
        'declare function handle (...args: unknown[]): unknown',
        'export const sample = \'Renamed.create() and import(\\\'to-remove\\\')\''
      ].join('\n'),
      'keep.ts': 'export const keep = (...values: number[]): number => values.length'
    })

    // The module is named once in the bundle: in the string that only shows an import.
    expect(code.split('to-remove')).toHaveLength(2)
    expect(code).toContain('Renamed.create() and import(\'to-remove\')')
    expect(exports.used()).toEqual(['object', 'object', 'object', 'object', 'object', 'undefined'])
    expect(exports.lazy()).toEqual({})
    expect(await exports.awaited()).toEqual({})
  })

  it('builds a file that only has a side-effect import or a dynamic import of a removed module', async () => {
    const { exports } = await bundle({
      'entry.ts': 'import \'to-remove\'\nexport const load = () => import(\'to-remove\')\nexport const ok = 1\n'
    })

    expect(exports.ok).toBe(1)
    expect(exports.load()).toEqual({})
  })

  it('builds a barrel that re-exports a removed module, for a file that imports from the barrel', async () => {
    const { code, exports } = await bundle({
      'barrel.ts': [
        'export { Http, Router as R } from \'to-remove\'',
        'export * from \'to-remove\'',
        'export * as everything from \'to-remove\'',
        'export { local } from \'./local\'',
        ''
      ].join('\n'),
      'local.ts': 'export const local = 1\n',
      'entry.ts': 'import { Http, R, everything, local } from \'./barrel\'\nexport const kinds = [typeof Http, typeof R, typeof everything, local]\n'
    })

    expect(code).not.toContain('to-remove\'')
    expect(exports.kinds).toEqual(['object', 'object', 'object', 1])
  })

  it('builds a file with a removed call at the start of a statement, a type and a member named like an import', async () => {
    const { exports } = await bundle({
      'entry.ts': [
        'import { Next, join, proc } from \'to-remove\'',
        '',
        'export const calls: string[] = []',
        'const path = { join (x: string): string { return `joined ${x}` } }',
        '',
        'export function run (next: Next<string, void>): string {',
        '  proc.on(\'exit\', () => calls.push(\'exit\'))',
        '  proc',
        '    .on(\'SIGINT\', () => calls.push(\'int\'))',
        '    .on(\'SIGTERM\', () => calls.push(\'term\'))',
        '  join(\'a\', \'b\') || calls.push(\'fallback\')',
        '  return path.join(\'a\') + [1, 2].join(\'-\') + String(typeof next)',
        '}',
        ''
      ].join('\n')
    })

    expect(exports.run()).toBe('joined a1-2undefined')
    expect(exports.calls).toEqual([])
  })
})

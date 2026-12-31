// @vitest-environment node
import { readFileSync } from 'node:fs'
import { removeImportsVitePlugin } from '../../src/cli/RemoveImportsVitePlugin'

// Every address is taken for a file that exists, see `RemoveImportsVitePlugin.missing.spec.ts` for the others.
vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
  existsSync: vi.fn(() => true)
}))

/**
 * What the plugin produced for code that mentions no removed identifier in a string, a template, a
 * comment or JSX text, captured from the implementation that rewrote the raw text, before the
 * plugin learned to leave those alone. Reading the code with a parser must not change a single byte
 * of any of these outputs, odd ones included: the behaviour is not being judged here, only held.
 *
 * Three of the captured outputs pinned a defect, and were corrected on purpose when the plugin learned
 * to read imports from the syntax tree (the other twenty are untouched):
 *
 * - `import('mod').then(() => {})` was cut at its first `)` and left `{} => {})`, a syntax error. It is
 *   now replaced whole (`existing mock`, `dynamic import then`).
 * - `import { Orig as Local }` rewrote `Orig`, a name the file does not have, and left every use of
 *   `Local` behind with its import gone, a ReferenceError at run time (`existing mock`, `alias`).
 */
const characterised: Array<{ name: string, modules: Array<string | RegExp>, id: string, source: string, output: string | undefined }> = [
  {
    name: 'existing mock',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      '',
      'import { Something, Another as Renamed, Module } from \'to-remove\'',
      'import NotRemoved from \'keep-it\'',
      '',
      '// Must not be removed',
      '// @Test()',
      '',
      '@Something()',
      'class Test {',
      '  constructor () {',
      '    const a = new Something()',
      '    const b = Renamed.create()',
      '    if (b === Renamed) {}',
      '    import(\'to-remove\').then(() => {})',
      '  }',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      '',
      'import NotRemoved from \'keep-it\'',
      '',
      '// Must not be removed',
      '// @Test()',
      '',
      'class Test {',
      '  constructor () {',
      '    const a = {}',
      '    const b = {}',
      '    if (b === undefined) {}',
      '    {}',
      '  }',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'default import and static call',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import Http from \'to-remove\'',
      'const r = Http.create()',
      'const t = Http',
      'export { r, t }',
      ''
    ].join('\n'),
    output: [
      '',
      'const r = {}',
      'const t = {}',
      'export { r, t }',
      ''
    ].join('\n')
  },
  {
    name: 'named import and call forms',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Foo, bar, Baz } from \'to-remove\'',
      'const a = new Foo(\'a\', "b")',
      'const b = bar(1)',
      'const c = Foo.make(\'/x\')',
      'const d = Baz.value',
      'console.log(a, b, c, d)',
      ''
    ].join('\n'),
    output: [
      '',
      'const a = {}',
      'const b = {}',
      'const c = {}',
      'const d = {}',
      'console.log(a, b, c, d)',
      ''
    ].join('\n')
  },
  {
    name: 'comparison forms',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Evt } from \'to-remove\'',
      'function f (v: unknown) {',
      '  if (v === Evt) return 1',
      '  if (v == Evt) return 2',
      '  if (v !== Evt) return 3',
      '  if (v != Evt) return 4',
      '  return Evt',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      'function f (v: unknown) {',
      '  if (v === undefined) return 1',
      '  if (v === undefined) return 2',
      '  if (v !== undefined) return 3',
      '  if (v !== undefined) return 4',
      '  return {}',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'stacked decorators',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Dec, Other } from \'to-remove\'',
      'import { Keep } from \'keep\'',
      '',
      '@Dec({ a: 1 })',
      '@Keep(\'x\')',
      '@Other()',
      'export class A {',
      '  run () { return 1 }',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      'import { Keep } from \'keep\'',
      '',
      '@Keep(\'x\')',
      'export class A {',
      '  run () { return 1 }',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'multi-line import and args',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import {',
      '  One,',
      '  Two',
      '} from \'to-remove\'',
      '',
      'const x = One.make(',
      '  1,',
      '  2',
      ')',
      'const y = new Two(',
      '  3',
      ')',
      'export { x, y }',
      ''
    ].join('\n'),
    output: [
      '',
      '',
      'const x = {}',
      'const y = {}',
      'export { x, y }',
      ''
    ].join('\n')
  },
  {
    name: 'several modules',
    modules: ['mod-a', 'mod-b'],
    id: '/f.ts',
    source: [
      'import { A } from \'mod-a\'',
      'import { B } from \'mod-b\'',
      'import { C } from \'mod-c\'',
      'const v = [A.go(), B.go(), C.go()]',
      'export default v',
      ''
    ].join('\n'),
    output: [
      '',
      '',
      'import { C } from \'mod-c\'',
      'const v = [{}, {}, C.go()]',
      'export default v',
      ''
    ].join('\n')
  },
  {
    name: 'regexp module',
    modules: [/@stone-js\/http-core/],
    id: '/f.ts',
    source: [
      'import Http from \'@stone-js/http-core\'',
      'import Other from \'@stone-js/router\'',
      'const x = Http.Response()',
      'const z = Other.a',
      'export { x, z }',
      ''
    ].join('\n'),
    output: [
      '',
      'import Other from \'@stone-js/router\'',
      'const x = {}',
      'const z = Other.a',
      'export { x, z }',
      ''
    ].join('\n')
  },
  {
    name: 'tsx with jsx',
    modules: ['to-remove'],
    id: '/f.tsx',
    source: [
      'import { Server } from \'to-remove\'',
      'import React from \'react\'',
      '',
      'export const View = () => {',
      '  const v = Server.read()',
      '  return <div className="box" onClick={() => Server.log(1)}>{v}</div>',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      'import React from \'react\'',
      '',
      'export const View = () => {',
      '  const v = {}',
      '  return <div className="box" onClick={() => {}}>{v}</div>',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'dynamic import then',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { X } from \'to-remove\'',
      'async function f () {',
      '  await import(\'to-remove\').then(m => m.go())',
      '  return X',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      'async function f () {',
      '  await {}',
      '  return {}',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'empty statements',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { X } from \'to-remove\'',
      '  ;  ',
      'const a = 1',
      ';',
      ''
    ].join('\n'),
    output: [
      '',
      'const a = 1',
      ''
    ].join('\n')
  },
  {
    name: 'no import of the module',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import Y from \'other\'',
      'const Z = Y.go()',
      ''
    ].join('\n'),
    output: undefined
  },
  {
    name: 'alias, only the local name is rewritten',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Orig as Local } from \'to-remove\'',
      'const a = Local.get()',
      'const b = Orig.get()',
      ''
    ].join('\n'),
    output: [
      '',
      'const a = {}',
      'const b = Orig.get()',
      ''
    ].join('\n')
  },
  {
    name: 'plain strings and comments without the identifier',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Net } from \'to-remove\'',
      '// a comment',
      '/* block */',
      'const s = \'plain text\'',
      'const t = `template ${1 + 1}`',
      'const r = /ab+c/g',
      'const u = Net.get(\'/path\')',
      'console.log(s, t, r, u)',
      ''
    ].join('\n'),
    output: [
      '',
      '// a comment',
      '/* block */',
      'const s = \'plain text\'',
      'const t = `template ${1 + 1}`',
      'const r = /ab+c/g',
      'const u = {}',
      'console.log(s, t, r, u)',
      ''
    ].join('\n')
  },
  {
    name: 'division and regex',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { K } from \'to-remove\'',
      'const a = 10 / 2 / 5',
      'const b = /x\\/y/.test(\'x/y\')',
      'const c = K.size / 2',
      'export { a, b, c }',
      ''
    ].join('\n'),
    output: [
      '',
      'const a = 10 / 2 / 5',
      'const b = /x\\/y/.test(\'x/y\')',
      'const c = {} / 2',
      'export { a, b, c }',
      ''
    ].join('\n')
  },
  {
    name: 'js file',
    modules: ['to-remove'],
    id: '/f.js',
    source: [
      'import K from \'to-remove\'',
      'export const v = K.x',
      ''
    ].join('\n'),
    output: [
      '',
      'export const v = {}',
      ''
    ].join('\n')
  },
  {
    name: 'mjs file',
    modules: ['to-remove'],
    id: '/f.mjs',
    source: [
      'import { K } from \'to-remove\'',
      'export const v = new K()',
      ''
    ].join('\n'),
    output: [
      '',
      'export const v = {}',
      ''
    ].join('\n')
  },
  {
    name: 'import only',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { K } from \'to-remove\'',
      'export const v = 1',
      ''
    ].join('\n'),
    output: [
      '',
      'export const v = 1',
      ''
    ].join('\n')
  },
  {
    name: 'type usage',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Evt } from \'to-remove\'',
      'export function f (e: Evt): Evt | undefined {',
      '  return e',
      '}',
      ''
    ].join('\n'),
    output: [
      '',
      'export function f (e: {}): {} | undefined {',
      '  return e',
      '}',
      ''
    ].join('\n')
  },
  {
    name: 'generic and arrow',
    modules: ['to-remove'],
    id: '/f.tsx',
    source: [
      'import { Box } from \'to-remove\'',
      'export const id = <T,>(x: T): T => x',
      'export const b = Box.create<number>(1)',
      'export const c = new Box<string>()',
      ''
    ].join('\n'),
    output: [
      '',
      'export const id = <T,>(x: T): T => x',
      'export const b = {}<number>(1)',
      'export const c = new {}<string>()',
      ''
    ].join('\n')
  },
  {
    name: 'template expression with code',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import { Cfg } from \'to-remove\'',
      'const s = `value-${Cfg.get()}-end`',
      'export { s }',
      ''
    ].join('\n'),
    output: [
      '',
      'const s = `value-${{}}-end`',
      'export { s }',
      ''
    ].join('\n')
  },
  {
    name: 'jsx expression container',
    modules: ['to-remove'],
    id: '/f.tsx',
    source: [
      'import { Cfg } from \'to-remove\'',
      'export const V = () => <p title={Cfg.title()}>{Cfg.body()}</p>',
      ''
    ].join('\n'),
    output: [
      '',
      'export const V = () => <p title={{}}>{{}}</p>',
      ''
    ].join('\n')
  },
  {
    name: 'semicolon free default and spaces',
    modules: ['to-remove'],
    id: '/f.ts',
    source: [
      'import   Http   from   \'to-remove\'  ',
      'Http.start( )',
      'const h = Http',
      ''
    ].join('\n'),
    output: [
      '  ',
      '{}',
      'const h = {}',
      ''
    ].join('\n')
  }
]

describe('removeImportsVitePlugin, the output it always produced for code', () => {
  it.each(characterised)('is unchanged for $name', ({ modules, id, source, output }) => {
    vi.mocked(readFileSync).mockReturnValueOnce(source)

    const result = (removeImportsVitePlugin(modules) as any).load.call({ addWatchFile: vi.fn(), warn: vi.fn() }, id)

    expect(result?.code).toBe(output)
  })
})

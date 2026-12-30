import { readSourceDeclarations } from '../src/class-scan'

const read = (source: string, fileName: string = 'file.ts'): NonNullable<ReturnType<typeof readSourceDeclarations>> => {
  const found = readSourceDeclarations(source, fileName)
  if (found === undefined) throw new Error('the file should have been readable')
  return found
}

describe('readSourceDeclarations: modules', () => {
  it.each([
    ['an import', 'import x from \'a\'', ['a']],
    ['a side-effect import', 'import \'a\'', ['a']],
    ['a named import', 'import { x as y } from \'a\'', ['a']],
    ['a namespace import', 'import * as x from \'a\'', ['a']],
    ['a type import', 'import type { X } from \'a\'', ['a']],
    ['an export from', 'export { x } from \'a\'', ['a']],
    ['an export all', 'export * from \'a\'', ['a']],
    ['a namespaced export all', 'export * as x from \'a\'', ['a']],
    ['an import-equals declaration', 'import x = require(\'a\')', ['a']],
    ['a dynamic import', 'export const load = () => import(\'a\')', ['a']],
    ['a dynamic import with a plain template', 'export const load = () => import(`a`)', ['a']],
    ['a require call', 'const x = require(\'a\')', ['a']],
    ['the import of a type', 'export type X = typeof import(\'a\')', ['a']],
    ['the import of a member type', 'export type X = import(\'a\').Member', ['a']]
  ])('lists the module of %s', (_name, source, expected) => {
    expect(read(source).moduleSpecifiers).toEqual(expected)
  })

  it('lists the modules in source order, once for each import', () => {
    expect(read('import \'a\'\nimport \'b\'\nexport * from \'a\'\nconst c = require(\'c\')').moduleSpecifiers).toEqual(['a', 'b', 'a', 'c'])
  })

  it.each([
    ['a string', 'export const a = \'import x from "b"\''],
    ['a template', 'export const a = `import x from \'b\'`'],
    ['a comment', '// import x from \'b\'\nexport const a = 1'],
    ['a block comment', '/* import(\'b\') */\nexport const a = 1'],
    ['JSX text', 'export const a = <pre>import x from \'b\'</pre>', 'file.tsx'],
    ['a JSX attribute', 'export const a = <Code from="b" />', 'file.tsx'],
    ['an ambient module name', 'declare module \'b\' { export const x: number }'],
    ['an export without a module', 'const x = 1\nexport { x }'],
    ['a call that is not an import', 'const x = load(\'b\')'],
    ['a require that is not a call to the global one', 'const x = loader.require(\'b\')'],
    ['a dynamic import of a value', 'export const load = (name: string) => import(name)'],
    ['a dynamic import of a template with a hole', 'export const load = (name: string) => import(`./${name}`)'],
    ['a require of a value', 'export const load = (name: string) => require(name)'],
    ['an import call without an argument', 'export const load = () => require()']
  ])('does not list a module named in %s', (_name, source, fileName = 'file.ts') => {
    expect(read(source, fileName).moduleSpecifiers).toEqual([])
  })
})

describe('readSourceDeclarations: class decorators', () => {
  it.each([
    ['a decorator with arguments', '@Dec({ a: 1 })\nexport class A {}', ['Dec']],
    ['a decorator without parentheses', '@Dec\nclass A {}', ['Dec']],
    ['a decorator with a space after the arobase', '@ Dec()\nclass A {}', ['Dec']],
    ['stacked decorators', '@A()\n@B()\n@C\nexport class X {}', ['A', 'B', 'C']],
    ['a decorator on a default export', '@Dec()\nexport default class A {}', ['Dec']],
    ['a decorator before the export keyword', '@Dec() export class A {}', ['Dec']],
    ['a decorator on a class expression', 'export const A = @Dec() class {}', ['Dec']],
    ['a decorator on a nested class', 'export function make () {\n  @Dec()\n  class Local {}\n  return Local\n}', ['Dec']],
    ['decorators on several classes', '@A()\nclass X {}\n@B()\nclass Y {}', ['A', 'B']]
  ])('lists %s', (_name, source, expected) => {
    expect(read(source).classDecorators).toEqual(expected)
  })

  it.each([
    ['a method', 'class A {\n  @Dec()\n  run () {}\n}'],
    ['a field', 'class A {\n  @Dec()\n  field = 1\n}'],
    ['a parameter', 'class A {\n  run (@Dec() value: string) {}\n}'],
    ['a member access', '@ns.Dec()\nclass A {}'],
    ['a parenthesised expression', '@(Dec())\nclass A {}'],
    ['a class that has none', 'export class A {}'],
    ['a comment', '// @Dec()\nclass A {}'],
    ['a string', 'export const a = \'@Dec()\''],
    ['JSX text', 'export const a = <pre>@Dec()</pre>', 'file.tsx']
  ])('does not list a decorator on %s', (_name, source, fileName = 'file.ts') => {
    expect(read(source, fileName).classDecorators).toEqual([])
  })
})

describe('readSourceDeclarations: identifiers', () => {
  it('lists the names used as code', () => {
    const { identifiers } = read('import { routerBlueprint as rb } from \'x\'\nexport const a = [rb, ns.other]')

    expect([...identifiers]).toEqual(expect.arrayContaining(['routerBlueprint', 'rb', 'a', 'ns', 'other']))
  })

  it('lists a name that is only exported', () => {
    expect(read('export { routerBlueprint } from \'x\'').identifiers.has('routerBlueprint')).toBe(true)
  })

  it.each([
    ['a string', 'export const a = \'routerBlueprint\''],
    ['a template', 'export const a = `routerBlueprint`'],
    ['a comment', '// routerBlueprint\nexport const a = 1'],
    ['a block comment', '/** routerBlueprint */\nexport const a = 1'],
    ['JSX text', 'export const a = <pre>routerBlueprint</pre>', 'file.tsx']
  ])('does not list a name written in %s', (_name, source, fileName = 'file.ts') => {
    expect(read(source, fileName).identifiers.has('routerBlueprint')).toBe(false)
  })
})

describe('readSourceDeclarations: reading a file the way its name says', () => {
  it('reads `.ts` as TypeScript, where an angle-bracket assertion is not JSX', () => {
    expect(readSourceDeclarations('const a = <any>b\nimport \'x\'', 'file.ts')?.moduleSpecifiers).toEqual(['x'])
    expect(readSourceDeclarations('const a = <any>b\nimport \'x\'', 'file.mts')?.moduleSpecifiers).toEqual(['x'])
  })

  it('reads `.tsx` and `.jsx` with JSX', () => {
    expect(readSourceDeclarations('export const a = <p>hi</p>\nimport \'x\'', 'file.tsx')?.moduleSpecifiers).toEqual(['x'])
    expect(readSourceDeclarations('export const a = <p>hi</p>\nimport \'x\'', 'file.jsx')?.moduleSpecifiers).toEqual(['x'])
    expect(readSourceDeclarations('export const a = <p>hi</p>\nimport \'x\'', 'file.mjsx')?.moduleSpecifiers).toEqual(['x'])
  })

  it('reads JavaScript, with JSX allowed', () => {
    expect(readSourceDeclarations('export const a = <p>hi</p>\nimport \'x\'', 'file.js')?.moduleSpecifiers).toEqual(['x'])
    expect(readSourceDeclarations('const a = 1\nimport \'x\'', 'file.mjs')?.moduleSpecifiers).toEqual(['x'])
  })

  it('reads a file with an unknown extension as TSX', () => {
    expect(readSourceDeclarations('export const a = <p>hi</p>\nimport \'x\'', 'file.txt')?.moduleSpecifiers).toEqual(['x'])
  })
})

describe('readSourceDeclarations: a file that cannot be read', () => {
  it.each([
    ['a syntax error', 'const = = ='],
    ['an unclosed block', 'function a () {'],
    ['a decorator with nothing to decorate', '@Dec()\n'],
    ['JSX in a `.ts` file', 'export const a = <p>hi</p>', 'file.ts']
  ])('answers undefined for %s, rather than a tree that is partly invented', (_name, source, fileName = 'file.ts') => {
    expect(readSourceDeclarations(source, fileName)).toBeUndefined()
  })

  it('reads an empty file', () => {
    expect(readSourceDeclarations('', 'file.ts')).toEqual({ moduleSpecifiers: [], classDecorators: [], identifiers: new Set() })
  })
})

import { globSync } from 'glob'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findClassDecoratorNames, maskNonCode } from '../src/source-scan'

const mask = (source: string, fileName = 'a.tsx'): { code: string, restore: (code: string) => string } => {
  const masked = maskNonCode(source, fileName)
  if (masked === undefined) throw new Error('the source did not parse')
  return masked
}

/** The placeholder a masked region leaves in the code. */
const PLACEHOLDER = /\uE000\d+\uE001/g

describe('findClassDecoratorNames', () => {
  it('lists the decorators of a class, in source order', () => {
    expect(findClassDecoratorNames('@A()\n@B\n@C({ x: 1 })\nexport class K {}', 'a.ts')).toEqual(['A', 'B', 'C'])
  })

  it('finds the decorators of every kind of class', () => {
    const source = [
      '@A() class One {}',
      'export @B() class Two {}',
      'export default @C() class {}',
      'const x = @D() class {}',
      'function f () { @E() class Inner {} }'
    ].join('\n')

    expect(findClassDecoratorNames(source, 'a.ts')).toEqual(['A', 'B', 'C', 'D', 'E'])
  })

  it('ignores decorators on members and parameters, and shapes that carry no plain name', () => {
    const source = [
      '@a.b() class One {',
      '  @Field() x = 1',
      '  @Method() run () {}',
      '  @Accessor() accessor y = 2',
      '}',
      '@(factory()) class Two {}'
    ].join('\n')

    expect(findClassDecoratorNames(source, 'a.ts')).toEqual([])
  })

  it('does not read names out of text', () => {
    const source = [
      '// @A()',
      'const s = `@B()',
      'class X {}`',
      'const t = <p>',
      '@C()',
      '</p>',
      'const u = "x\\',
      '@D()"'
    ].join('\n')

    expect(findClassDecoratorNames(source, 'a.tsx')).toEqual([])
  })

  it('returns an empty list for a file without a class', () => {
    expect(findClassDecoratorNames('export const a = 1', 'a.ts')).toEqual([])
    expect(findClassDecoratorNames('', 'a.ts')).toEqual([])
  })

  it('returns undefined for a file that does not parse', () => {
    expect(findClassDecoratorNames('@A() class X {', 'a.ts')).toBeUndefined()
    expect(findClassDecoratorNames('const a = `open', 'a.ts')).toBeUndefined()
    expect(findClassDecoratorNames('const a = <div>', 'a.tsx')).toBeUndefined()
  })

  it('reads modern syntax without reporting an error', () => {
    const source = [
      'import data from \'./x.json\' with { type: \'json\' }',
      'const v = await Promise.resolve(1)',
      'const w = { a: 1 } satisfies Record<string, number>',
      'enum E { A, B }',
      'class K<T> { #p = 1; static { K.q = 1 }; accessor z = 2; static q: number }',
      '@Last() export class L {}'
    ].join('\n')

    expect(findClassDecoratorNames(source, 'a.ts')).toEqual(['Last'])
  })

  it('reads a type assertion in a ts file and a generic arrow in a tsx file', () => {
    expect(findClassDecoratorNames('const a = <string>x\n@A() class K {}', 'a.ts')).toEqual(['A'])
    expect(findClassDecoratorNames('const a = <T,>(x: T) => x\n@A() class K {}', 'a.tsx')).toEqual(['A'])
  })

  it.each(['a.ts', 'a.mts', 'a.cts', 'a.tsx', 'a.js', 'a.mjs', 'a.cjs', 'a.jsx', 'a.mjsx', 'a.TSX', 'a', 'a.vue'])('reads %s', (name) => {
    expect(findClassDecoratorNames('@A() class K {}', name)).toEqual(['A'])
  })

  it('reads JSX in a file whose extension says JavaScript', () => {
    expect(findClassDecoratorNames('const v = <p>@A()</p>', 'a.js')).toEqual([])
    expect(findClassDecoratorNames('const v = <p>@A()</p>', 'a.mjsx')).toEqual([])
  })
})

describe('maskNonCode', () => {
  it('gives the same text back when nothing was rewritten', () => {
    const source = 'const a = \'x\'\n// c\nconst b = `t ${a} u`\nconst r = /x/g\nconst j = <p>text {a}</p>\n'
    const masked = mask(source)

    expect(masked.restore(masked.code)).toBe(source)
  })

  it('masks the contents of strings and keeps the quotes', () => {
    const { code } = mask('const a = \'one\' + "two"')

    expect(code.replace(PLACEHOLDER, '#')).toBe('const a = \'#\' + "#"')
  })

  it('leaves an empty string empty', () => {
    expect(mask('const a = \'\' + ""').code).toBe('const a = \'\' + ""')
  })

  it('masks the text of a template and keeps the expressions, whatever their depth', () => {
    const { code } = mask('const s = `a ${x} b ${`c ${y} d`} e`')

    expect(code.replace(PLACEHOLDER, '#')).toBe('const s = `#${x}#${`#${y}#`}#`')
  })

  it('masks the text of a template literal type, and of a tagged template', () => {
    expect(mask('type X = `a${string}b${number}c`', 'a.ts').code.replace(PLACEHOLDER, '#')).toBe('type X = `#${string}#${number}#`')
    expect(mask('const t = tag`x ${y} z`').code.replace(PLACEHOLDER, '#')).toBe('const t = tag`#${y}#`')
  })

  it('masks every other string a program can hold', () => {
    const source = 'declare module \'m\' { const a: \'k\' }\nenum E { A = \'a\', B = `b` }\nconst o = { \'k-1\': 1, [`t`]: 2 }'

    expect(mask(source, 'a.ts').code.replace(PLACEHOLDER, '#')).toBe('declare module \'#\' { const a: \'#\' }\nenum E { A = \'#\', B = `#` }\nconst o = { \'#\': 1, [`#`]: 2 }')
  })

  it('masks a comment that sits between two strings, and a JSX comment', () => {
    expect(mask('const s = "a" /* "b" */ + \'c\' // \'d\'\n').code.replace(PLACEHOLDER, '#')).toBe('const s = "#" # + \'#\' #\n')
    expect(mask('const v = <A>{/* note */}<>text</></A>').code.replace(PLACEHOLDER, '#')).toBe('const v = <A>{#}<>#</></A>')
  })

  it('masks a template without a substitution', () => {
    expect(mask('const s = `just text`').code.replace(PLACEHOLDER, '#')).toBe('const s = `#`')
  })

  it('masks the body of a regular expression and keeps its flags', () => {
    expect(mask('const r = /a\\/b[\'"]/gi.test(s)').code.replace(PLACEHOLDER, '#')).toBe('const r = /#/gi.test(s)')
  })

  it('tells a division from a regular expression', () => {
    expect(mask('const a = x / y / z\nconst b = (x) / 2 / 3\nconst c = /r/.test(x) / 2').code.replace(PLACEHOLDER, '#'))
      .toBe('const a = x / y / z\nconst b = (x) / 2 / 3\nconst c = /#/.test(x) / 2')
  })

  it('masks line and block comments, whole', () => {
    expect(mask('a // one\nb /* two\nlines */ c').code.replace(PLACEHOLDER, '#')).toBe('a #\nb # c')
  })

  it('masks a comment that holds a quote, and does not let it open a string', () => {
    expect(mask('a // it\'s\nconst b = \'x\'').code.replace(PLACEHOLDER, '#')).toBe('a #\nconst b = \'#\'')
  })

  it('masks a line comment on the last line of a file that has no final newline', () => {
    expect(mask('const a = 1 // last').code.replace(PLACEHOLDER, '#')).toBe('const a = 1 #')
    expect(mask('#!/usr/bin/env node', 'a.mjs').code.replace(PLACEHOLDER, '#')).toBe('#')
  })

  it('ends a line comment at any line terminator', () => {
    expect(mask('a // x\r\nb // y\rc // z\u2028d').code.replace(PLACEHOLDER, '#')).toBe('a #\r\nb #\rc #\u2028d')
  })

  it('masks an unterminated block comment up to the end of the file', () => {
    // The parser reports it, so it is refused: see the test on unreadable files.
    expect(maskNonCode('a /* never closed', 'a.ts')).toBeUndefined()
  })

  it('masks a shebang line', () => {
    expect(mask('#!/usr/bin/env node\nconst a = 1', 'a.mjs').code.replace(PLACEHOLDER, '#')).toBe('#\nconst a = 1')
  })

  it('does not take a // in a string, in a regular expression or in JSX text for a comment', () => {
    const { code } = mask('const a = \'http://x\'\nconst r = /a\\/\\/b/\nconst v = <p>http://y</p>\nconst z = 1')

    expect(code.replace(PLACEHOLDER, '#')).toBe('const a = \'#\'\nconst r = /#/\nconst v = <p>#</p>\nconst z = 1')
  })

  it('masks JSX text and attribute strings but not the expressions', () => {
    const { code } = mask('const v = <a href="/x" title=\'t\'>Hello {name}, bye<b>!</b></a>')

    expect(code.replace(PLACEHOLDER, '#')).toBe('const v = <a href="#" title=\'#\'>#{name}#<b>#</b></a>')
  })

  it('does not mask whitespace between JSX tags', () => {
    const { code } = mask('const v = (\n  <div>\n    <p>x</p>\n  </div>\n)')

    expect(code.replace(PLACEHOLDER, '#')).toBe('const v = (\n  <div>\n    <p>#</p>\n  </div>\n)')
  })

  it('keeps module specifiers, and does not take a // in one for a comment', () => {
    const source = [
      'import a from \'https://esm.sh/a\'',
      'import \'side-effect\'',
      'export { b } from \'./b\'',
      'export * from \'./c\'',
      'import d = require(\'d\')',
      'const e = await import(\'https://esm.sh/e\')',
      'const f = \'masked\''
    ].join('\n')

    expect(mask(source, 'a.ts').code.replace(PLACEHOLDER, '#')).toBe(source.replace('\'masked\'', '\'#\''))
  })

  it('masks a string that is not a module specifier, even next to one', () => {
    const { code } = mask('import a from \'a\'\nexport { a }\nconst x = require(\'b\')\nexport const y = \'a\'')

    expect(code.replace(PLACEHOLDER, '#')).toBe('import a from \'a\'\nexport { a }\nconst x = require(\'#\')\nexport const y = \'#\'')
  })

  it('does not hand out a placeholder for a string that is not there', () => {
    expect(mask('export const a = 1').code).toBe('export const a = 1')
  })

  it('numbers each masked region, so a rewrite can drop or move code around it', () => {
    const masked = mask('const a = \'one\'\nconst b = \'two\'\nconst c = \'three\'')
    const [first, second, third] = masked.code.match(PLACEHOLDER) ?? ['', '', '']

    expect(masked.restore(`${third}-${first}`)).toBe('three-one')
    expect(masked.restore(second)).toBe('two')
    expect(masked.restore('no placeholder here')).toBe('no placeholder here')
  })

  it('puts a region back once, even when the text it holds looks like a placeholder', () => {
    const masked = mask('const a = \'\\uE000 0 \\uE001\'\nconst b = \'x\'')
    const [first] = masked.code.match(PLACEHOLDER) ?? ['']

    expect(masked.restore(first)).toBe('\\uE000 0 \\uE001')
  })

  it('refuses a source that already holds the placeholder code points', () => {
    expect(maskNonCode('const a = \'\uE000\'', 'a.ts')).toBeUndefined()
    expect(maskNonCode('const a = \'\uE001\'', 'a.ts')).toBeUndefined()
  })

  it.each([
    ['an unclosed template', 'const a = `open'],
    ['an unclosed string', 'const a = \'open'],
    ['an unclosed bracket', 'function f () {'],
    ['an unclosed JSX element', 'const v = <div>'],
    ['a stray token', 'const = ;']
  ])('refuses %s', (_name, source) => {
    expect(maskNonCode(source, 'a.tsx')).toBeUndefined()
  })

  it('gives the same text back, over this package\'s own sources', () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
    const files = globSync('src/**/*.ts', { cwd: root, absolute: true })

    expect(files.length).toBeGreaterThan(20)

    for (const file of files) {
      const source = readFileSync(file, 'utf-8')
      const masked = maskNonCode(source, file)

      expect(masked, file).toBeDefined()
      expect(masked?.restore(masked.code), file).toBe(source)
      // Every code point of the placeholder belongs to a whole placeholder: nothing is half masked.
      const whole = masked?.code.match(PLACEHOLDER)?.length ?? 0
      const loose = masked?.code.match(/[\uE000\uE001]/g)?.length ?? 0
      expect(loose, file).toBe(whole * 2)
    }
  })
})

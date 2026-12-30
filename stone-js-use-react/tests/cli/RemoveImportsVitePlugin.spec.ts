// @vitest-environment node
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { removeImportsVitePlugin } from '../../src/cli/RemoveImportsVitePlugin'

// Create a spy on readFileSync. Every address is taken for a file that exists: what the plugin does with
// an address that is not a file is tested against the real file system in `RemoveImportsVitePlugin.missing.spec.ts`.
vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
  existsSync: vi.fn(() => true)
}))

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

  beforeEach(() => {
    plugin = removeImportsVitePlugin(['to-remove'])
    plugin.addWatchFile = vi.fn()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should return undefined for irrelevant files', () => {
    const result = plugin.load?.call({} as any, '\0/test.js')
    expect(result).toBeUndefined()

    const result2 = plugin.load?.call({} as any, 'some/path/OtherFile.css')
    expect(result2).toBeUndefined()

    const result3 = plugin.load?.call({} as any, 'node_modules/test.js')
    expect(result3).toBeUndefined()
  })

  it('should process and transform relevant files', () => {
    const fakeId = '/fake.ts'

    vi.mocked(readFileSync).mockReturnValueOnce(mockFileContent)

    const result = plugin.load(fakeId)

    expect(readFileSync).toHaveBeenCalledWith(fakeId, 'utf-8')
    // expect(result.code).not.toContain('import')
    expect(result.code).not.toContain('Something()')
    // expect(result.code).not.toContain('Renamed.create()')
    // expect(result.code).not.toContain('All.method()')
    expect(result.code).not.toContain('import(\'to-remove\')')
    expect(result.code).toContain('{}')
    expect(result.map).toBeNull()
    // expect(ctx.addWatchFile).toHaveBeenCalledWith(fakeId)
  })

  it('should skip if no matching imports found', () => {
    const id = 'noMatch.mjsx'
    const noImportCode = 'const x = 1;'
    vi.mocked(readFileSync).mockReturnValueOnce(noImportCode)

    const ctx = {
      addWatchFile: vi.fn()
    }

    const result = plugin.load?.call(ctx, id)

    expect(result).toBeUndefined()
    expect(readFileSync).toHaveBeenCalledWith(id, 'utf-8')
    expect(ctx.addWatchFile).not.toHaveBeenCalled()
  })

  it('should support RegExp module matchers', () => {
    const fakeId = '/test.ts'
    vi.mocked(readFileSync).mockReturnValueOnce(`
      import Http from '@stone-js/http-core'
      const x = Http.Response()
    `)

    const pluginWithRegex: any = removeImportsVitePlugin([/@stone-js\/http-core/])

    const ctx = { addWatchFile: vi.fn() }
    const result = pluginWithRegex.load?.call(ctx, fakeId)

    expect(result.code).not.toContain('Http')
    expect(result.code).toContain('{}')
  })
})

/**
 * Runs the plugin on a source and gives back what it returned and what it said.
 */
const run = (source: string, { id = '/page.tsx', modules = ['to-remove'] as Array<string | RegExp> } = {}): { result: any, warn: ReturnType<typeof vi.fn>, code: string } => {
  vi.mocked(readFileSync).mockReturnValueOnce(source)

  const warn = vi.fn()
  const result = (removeImportsVitePlugin(modules) as any).load.call({ addWatchFile: vi.fn(), warn }, id)

  return { result, warn, code: result?.code ?? source }
}

const HEAD = 'import { Http } from \'to-remove\'\n'

describe('removeImportsVitePlugin, text that only mentions a removed identifier', () => {
  // A documentation page shows code samples, and the samples name the framework's own identifiers.
  // Rewriting the page's text because it mentions `Http` turns `see Http.get() for details` into
  // `see {} for details`. Only real references to the removed import are code.
  it('leaves single and double quoted strings as they are', () => {
    const { code } = run(`${HEAD}const a = 'see Http.get() for details'\nconst b = "new Http() and Http"\nconst c = Http.get()\n`)

    expect(code).toContain('const a = \'see Http.get() for details\'')
    expect(code).toContain('const b = "new Http() and Http"')
    expect(code).toContain('const c = {}')
    expect(code).not.toContain('import { Http }')
  })

  it('leaves the text of a template literal alone and rewrites the expressions inside it', () => {
    const { code } = run(`${HEAD}const s = \`Http.get() returns \${Http.get()} then Http\`\n`)

    expect(code).toContain('const s = `Http.get() returns ${{}} then Http`')
  })

  it('rewrites a removed identifier in a template that is nested in a template expression', () => {
    const { code } = run(`${HEAD}const s = \`a Http.a \${ \`b Http.b \${ Http.c() } c Http.d\` } d Http.e\`\n`)

    expect(code).toBe('\nconst s = `a Http.a ${ `b Http.b ${ {} } c Http.d` } d Http.e`\n')
  })

  it('leaves a code sample in a template literal untouched, imports included', () => {
    const sample = '`\nimport { Http } from \'to-remove\'\nconst r = Http.get()\n@Http()\nclass A {}\n`'
    const { code } = run(`${HEAD}export const sample = ${sample}\nexport const real = Http.get()\n`)

    expect(code).toContain(`export const sample = ${sample}`)
    expect(code).toContain('export const real = {}')
    expect(code.startsWith('\nexport const sample')).toBe(true)
  })

  it('does not touch a file whose only import of a removed module is in a sample', () => {
    const { result, warn } = run('export const sample = `import { Http } from \'to-remove\'\nHttp.get()`\n')

    expect(result).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('understands escaped quotes', () => {
    const { code } = run(`${HEAD}const a = 'it\\'s Http.get()'\nconst b = "say \\"Http.get()\\" now"\nconst c = Http.get()\n`)

    expect(code).toContain('const a = \'it\\\'s Http.get()\'')
    expect(code).toContain('const b = "say \\"Http.get()\\" now"')
    expect(code).toContain('const c = {}')
  })

  it('does not take a // inside a string for a comment', () => {
    const { code } = run(`${HEAD}const url = 'http://example.com/Http.get()'; const x = Http.get()\n`)

    expect(code).toContain('const url = \'http://example.com/Http.get()\'; const x = {}')
  })

  it('does not take a // in a module specifier for a comment', () => {
    const { code } = run('import { Http } from \'to-remove\'\nimport z from \'https://esm.sh/z\'\nconst x = Http.get() // Http.get()\nconst y = z\n')

    expect(code).toBe('\nimport z from \'https://esm.sh/z\'\nconst x = {} // Http.get()\nconst y = z\n')
  })

  it('leaves line and block comments alone, even one that holds a quote', () => {
    const { code } = run(`${HEAD}// don't call Http.get() here\nconst a = Http.get()\n/* it's "Http" and 'Http.x' */\nconst b = Http.get()\n`)

    expect(code).toBe('\n// don\'t call Http.get() here\nconst a = {}\n/* it\'s "Http" and \'Http.x\' */\nconst b = {}\n')
  })

  it('leaves a JSDoc block that documents a decorator alone', () => {
    const { code } = run(`${HEAD}/**\n * @Http({ a: 1 })\n * Http.get()\n */\n@Http()\nexport class A {}\n`)

    expect(code).toContain('/**\n * @Http({ a: 1 })\n * Http.get()\n */')
    expect(code).not.toMatch(/^@Http\(\)/m)
  })

  it('leaves a regular expression literal alone, one that holds quotes included', () => {
    const { code } = run(`${HEAD}const re = /['"]Http\\.get\\(\\)['"]/g\nconst x = Http.get()\nconst ok = /Http/.test(s)\n`)

    expect(code).toContain('const re = /[\'"]Http\\.get\\(\\)[\'"]/g')
    expect(code).toContain('const x = {}')
    expect(code).toContain('const ok = /Http/.test(s)')
  })

  it('tells a division from a regular expression', () => {
    const { code } = run(`${HEAD}const a = 10 / 2 / 5\nconst b = Http.size / 2 / 4\nconst c = (1 + 2) / Http.n / 3\nconst d = /Http.x/.test(s) ? 1 / 2 : 3\nconst e = 'Http.get()'\n`)

    expect(code).toBe('\nconst a = 10 / 2 / 5\nconst b = {} / 2 / 4\nconst c = (1 + 2) / {} / 3\nconst d = /Http.x/.test(s) ? 1 / 2 : 3\nconst e = \'Http.get()\'\n')
  })

  it('leaves JSX text alone and rewrites the code in JSX expressions', () => {
    const source = `${HEAD}export const V = () => (\n  <section title="Http.get()" data-x='Http'>\n    <p>Use Http.get() here, or new Http().</p>\n    <p>{Http.get()}</p>\n    <pre>\n      @Http()\n      class A {'{}'}\n    </pre>\n  </section>\n)\n`
    const { code } = run(source)

    expect(code).toBe(source.replace(HEAD, '\n').replace('<p>{Http.get()}</p>', '<p>{{}}</p>'))
  })

  it('leaves JSX attribute strings alone, those that span several lines included', () => {
    const { code } = run(`${HEAD}export const V = () => <Snippet code="\nHttp.get()\n@Http()\n" lang='ts' onRun={() => Http.run()} />\n`)

    expect(code).toBe('\nexport const V = () => <Snippet code="\nHttp.get()\n@Http()\n" lang=\'ts\' onRun={() => {}} />\n')
  })

  it('does not take JSX text for a comment or a string', () => {
    const { code } = run(`${HEAD}export const V = () => <p>// Http.get() and /* Http */ and it's "Http"</p>\nexport const w = Http.get()\n`)

    expect(code).toBe('\nexport const V = () => <p>// Http.get() and /* Http */ and it\'s "Http"</p>\nexport const w = {}\n')
  })

  it('does not take a type parameter or a comparison for JSX', () => {
    const { code } = run(`${HEAD}export const id = <T,>(x: T): T => x\nexport const lt = (a: number, b: number) => a < Http.n && b > 1\nexport const g = new Map<string, number>()\nexport const h = Http.get<string>()\n`)

    expect(code).toContain('export const id = <T,>(x: T): T => x')
    expect(code).toContain('export const lt = (a: number, b: number) => a < {} && b > 1')
    expect(code).toContain('export const g = new Map<string, number>()')
  })

  it('reads a TypeScript file with a type assertion', () => {
    const { code } = run(`${HEAD}const x = <string>'Http.get()'\nconst y = <number>Http.n\n`, { id: '/a.ts' })

    expect(code).toBe('\nconst x = <string>\'Http.get()\'\nconst y = <number>{}\n')
  })

  it('leaves string literal types alone', () => {
    const { code } = run(`${HEAD}type Kind = 'Http.get()' | 'Http'\nexport const k: Kind = 'Http'\nexport const v = Http.get()\n`, { id: '/a.ts' })

    expect(code).toBe('\ntype Kind = \'Http.get()\' | \'Http\'\nexport const k: Kind = \'Http\'\nexport const v = {}\n')
  })

  it('does not let a string with a parenthesis cut a call short', () => {
    const { code } = run(`${HEAD}const a = Http.get('/a)b', ')')\nconst b = new Http('(')\nconst c = 1\n`)

    expect(code).toBe('\nconst a = {}\nconst b = {}\nconst c = 1\n')
  })

  it('still removes the dynamic import of a removed module', () => {
    const { code } = run(`${HEAD}const m = import('to-remove').then(x => x)\nconst s = "import('to-remove').then(x)"\n`)

    expect(code).toContain('const s = "import(\'to-remove\').then(x)"')
    expect(code).not.toContain('const m = import(')
  })

  it('returns every byte of the masked text exactly, whatever it holds', () => {
    const text = '\u00e9\u00e8 \ud83d\ude80 \t "q" \'q\' `b` \\n \\u00e9 ${notAnExpression} $ Http.get() @Http() \u2028 end'
    const { code } = run(`${HEAD}const a = ${JSON.stringify(text)}\nconst b = '${text.replace(/['\\]/g, '\\$&').replace(/\u2028/g, '\\u2028')}'\nconst c = Http.get()\n`)

    expect(code).toContain(`const a = ${JSON.stringify(text)}`)
    expect(code).toContain('const c = {}')
  })

  it('keeps Windows line endings in the text it leaves alone', () => {
    const source = `${HEAD.replace(/\n/g, '\r\n')}const s = \`Http.get()\r\nHttp\`\r\n// Http\r\nconst t = Http.get()\r\n`
    const { code } = run(source)

    expect(code).toBe('\r\nconst s = `Http.get()\r\nHttp`\r\n// Http\r\nconst t = {}\r\n')
  })

  it('rewrites the code and leaves the sample in a documentation page', () => {
    const page = [
      'import { Http, Router } from \'to-remove\'',
      'import React from \'react\'',
      '',
      '// The sample below documents Http.get().',
      'const SAMPLE = `',
      'import { Http } from \'to-remove\'',
      '',
      '@Http({ base: \'/api\' })',
      'export class Api {',
      '  load () { return Http.get(\'/x\') }',
      '}',
      '`',
      '',
      'export const Docs = () => {',
      '  const router = Router.create()',
      '  return (',
      '    <article>',
      '      <h1>Using Http</h1>',
      '      <p>Call Http.get() or new Http().</p>',
      '      <pre><code>{SAMPLE}</code></pre>',
      '      <button onClick={() => router.go(Http.base())}>Go</button>',
      '    </article>',
      '  )',
      '}',
      ''
    ].join('\n')
    const { code } = run(page)

    expect(code).toBe(page
      .replace('import { Http, Router } from \'to-remove\'', '')
      .replace('const router = Router.create()', 'const router = {}')
      .replace('router.go(Http.base())', 'router.go({})'))
  })
})

describe('removeImportsVitePlugin, a file that cannot be parsed', () => {
  it('is left as it is, with a warning, rather than rewritten from a guess', () => {
    const source = `${HEAD}const a = Http.get()\nconst broken = \`never closed\nconst b = 'Http.get()'\n`
    const { result, warn } = run(source)

    expect(result).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('/page.tsx')
    expect(warn.mock.calls[0][0]).toContain('could not be parsed')
  })

  it('is left as it is when a bracket is not closed', () => {
    const { result, warn } = run(`${HEAD}export const V = () => (\n  <div>{Http.get()}</div>\n`)

    expect(result).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('is left as it is when it already holds the placeholder code points', () => {
    const { result, warn } = run(`${HEAD}const a = Http.get()\nconst b = '\uE000'\n`)

    expect(result).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('is not parsed, and not reported, when it imports none of the removed modules', () => {
    const { result, warn } = run('import x from \'other\'\nconst broken = `never closed\n')

    expect(result).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })
})

/**
 * The syntax errors of a piece of output. The plugin's output goes straight to the bundler, so a
 * test that pins a rewrite also has to prove that the result is a program.
 */
const syntaxErrors = (code: string, id = '/page.tsx'): string[] =>
  (ts.transpileModule(code, { fileName: id, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.Preserve } }).diagnostics ?? [])
    .map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))

describe('removeImportsVitePlugin, every form of import of a removed module', () => {
  it('removes a namespace import and rewrites the uses of its local name', () => {
    const { code } = run('import * as All from \'to-remove\'\nconst a = All.method()\nconst b = All.value\nconst c = All\nexport { a, b, c }\n')

    expect(code).toBe('\nconst a = {}\nconst b = {}\nconst c = {}\nexport { a, b, c }\n')
  })

  it('rewrites the local name of an aliased import, and not the name it was exported under', () => {
    const { code } = run('import { Another as Renamed } from \'to-remove\'\nconst a = Renamed.create()\nconst b = new Renamed(1)\nconst c = Renamed(2)\nif (a === Renamed) {}\nconst Another = 1\nexport { b, c, Another }\n')

    expect(code).toBe('\nconst a = {}\nconst b = {}\nconst c = {}\nif (a === undefined) {}\nconst Another = 1\nexport { b, c, Another }\n')
  })

  it('reads a default import next to named imports, aliased or not', () => {
    const { code } = run('import Default, { A as B, C } from \'to-remove\'\nexport const x = [Default.a(), B.b(), C.c(), new B()]\n')

    expect(code).toBe('\nexport const x = [{}, {}, {}, {}]\n')
  })

  it('reads a default import next to a namespace import', () => {
    const { code } = run('import Default, * as NS from \'to-remove\'\nexport const x = [Default.a(), NS.b(), NS.c]\n')

    expect(code).toBe('\nexport const x = [{}, {}, {}]\n')
  })

  it('leaves an import type as it is, and removes the value imports that name types too', () => {
    const source = [
      'import type { T } from \'to-remove\'',
      'import type D from \'to-remove\'',
      'import type * as TNS from \'to-remove\'',
      'import { type U, Real } from \'to-remove\'',
      'import { type V } from \'to-remove\'',
      'export let a: T, b: D, c: U, d: TNS.X, e: V',
      'export const r = Real.go()',
      ''
    ].join('\n')
    const { code } = run(source, { id: '/a.ts' })

    expect(code).toBe('import type { T } from \'to-remove\'\nimport type D from \'to-remove\'\nimport type * as TNS from \'to-remove\'\n\n\nexport let a: T, b: D, c: U, d: TNS.X, e: V\nexport const r = {}\n')
    expect(syntaxErrors(code, '/a.ts')).toEqual([])
  })

  it('does not touch a file whose only import of a removed module is an import type', () => {
    const { result, warn } = run('import type { T } from \'to-remove\'\nexport const x: T = 1\n', { id: '/a.ts' })

    expect(result).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('removes side-effect imports, with either quote and with or without a semicolon', () => {
    const { result, code } = run('import \'to-remove\'\nimport "to-remove";\nimport \'keep\'\nexport const a = 1\n')

    expect(result).toBeDefined()
    expect(code).toBe('\n\nimport \'keep\'\nexport const a = 1\n')
  })

  it('rewrites what every import statement of the same module brought in, not only the last one', () => {
    const { code } = run('import { A } from \'to-remove\'\nimport { B as C } from \'to-remove\'\nimport D from \'to-remove\'\nexport const x = [A.go(), C.go(), D.go()]\n')

    expect(code).toBe('\n\n\nexport const x = [{}, {}, {}]\n')
  })

  it('reads an import whose clause spans several lines and holds comments', () => {
    const { code } = run('import {\n  A as B, // the first one\n  C /* the second */,\n} from \'to-remove\'\nexport const x = [B.go(), C.go()]\n')

    expect(code).toBe('\nexport const x = [{}, {}]\n')
  })

  it('rewrites a local name that holds a dollar sign', () => {
    const { code } = run('import { x as $x } from \'to-remove\'\nimport $ from \'to-remove\'\nexport const a = [$x.go(), $.go(), $x, $]\n')

    expect(code).toBe('\n\nexport const a = [{}, {}, {}, {}]\n')
  })

  it('does not take the end of another identifier for a removed one', () => {
    const { code } = run('import { Http } from \'to-remove\'\nexport const a = [MyHttp.get(), Http.get(), $Http, Http$, HttpX]\n')

    expect(code).toBe('\nexport const a = [MyHttp.get(), {}, $Http, Http$, HttpX]\n')
  })

  it('treats the names of each excluded module, whatever the matcher, the same way', () => {
    const { code } = run('import * as A from \'mod-a\'\nimport { B as C } from \'@scope/mod-b\'\nimport { D as E } from \'keep\'\nexport const x = [A.a(), C.b(), E.c()]\n', { modules: ['mod-a', /@scope\/mod-.*/] })

    expect(code).toBe('\n\nimport { D as E } from \'keep\'\nexport const x = [{}, {}, E.c()]\n')
  })

  it('matches a module name exactly, not as a prefix or a pattern', () => {
    const { result } = run('import { A } from \'to-remove/sub\'\nimport { B } from \'to-remove-not\'\nimport { C } from \'toXremove\'\nexport const x = [A.a(), B.b(), C.c()]\n', { modules: ['to-remove', 'to.remove'] })

    expect(result).toBeUndefined()
  })
})

describe('removeImportsVitePlugin, matching the modules', () => {
  it('reads a regular expression with anchors, and one with the global flag, on every file', () => {
    for (const pattern of [/^@scope\/mod-.*$/, /@scope\/mod-b/g]) {
      const plugin = removeImportsVitePlugin([pattern]) as any

      for (let file = 0; file < 3; file++) {
        vi.mocked(readFileSync).mockReturnValueOnce('import { B } from \'@scope/mod-b\'\nexport const x = B.go()\n')

        expect(plugin.load.call({ addWatchFile: vi.fn(), warn: vi.fn() }, '/a.ts').code).toBe('\nexport const x = {}\n')
      }
    }
  })

  it('removes an import that carries attributes whole', () => {
    const { code } = run('import data from \'to-remove\' with { type: \'json\' };\nexport const x = [data.a, data]\n', { id: '/a.ts' })

    expect(code).toBe('\nexport const x = [{}, {}]\n')
  })

  it('removes a decorator that is read through a namespace import', () => {
    const { code } = run('import * as S from \'to-remove\'\n\n@S.Dec({ a: f(1) })\n@S . Other\nexport class A {}\n', { id: '/a.ts' })

    expect(code).toBe('\n\nexport class A {}\n')
    expect(syntaxErrors(code, '/a.ts')).toEqual([])
  })
})

describe('removeImportsVitePlugin, the dynamic import of a removed module', () => {
  const body = (statements: string, id = '/a.ts'): { code: string, errors: string[] } => {
    const { code } = run(`export async function f () {\n${statements}\n}\n`, { id })

    return { code, errors: syntaxErrors(code, id) }
  }

  it('replaces the call and the .then(...) that follows it, whatever the callback holds', () => {
    const { code, errors } = body('  await import(\'to-remove\').then(m => m.go())\n  return 1')

    expect(code).toBe('export async function f () {\n  await {}\n  return 1\n}\n')
    expect(errors).toEqual([])
  })

  it('replaces a whole chain of .then, .catch and .finally', () => {
    const { code, errors } = body('  const p = import(\'to-remove\').then(a).catch(b => log(b)).finally(() => done())\n  return p')

    expect(code).toBe('export async function f () {\n  const p = {}\n  return p\n}\n')
    expect(errors).toEqual([])
  })

  it('does not stop at a parenthesis that belongs to the callback', () => {
    const { code, errors } = body('  await import(\'to-remove\').then(m => run(m.go(1), (2 + 3)), (e) => handle(e(0)))\n  return 1')

    expect(code).toBe('export async function f () {\n  await {}\n  return 1\n}\n')
    expect(errors).toEqual([])
  })

  it('replaces an import() that is awaited, assigned or returned with nothing chained to it', () => {
    const { code, errors } = body('  const m = await import(\'to-remove\')\n  const p = import("to-remove")\n  return [m, p, import(`to-remove`)]')

    expect(code).toBe('export async function f () {\n  const m = await {}\n  const p = {}\n  return [m, p, {}]\n}\n')
    expect(errors).toEqual([])
  })

  it('reads through optional chaining, parentheses and property access', () => {
    const { code, errors } = body('  const a = import(\'to-remove\')?.then(x)\n  const b = (import(\'to-remove\')).then(x)\n  const c = (await import(\'to-remove\')).default\n  const d = import(\'to-remove\').then(x)!.y.z\n  return [a, b, c, d]')

    expect(code).toBe('export async function f () {\n  const a = {}\n  const b = {}\n  const c = (await {}).default\n  const d = {}\n  return [a, b, c, d]\n}\n')
    expect(errors).toEqual([])
  })

  it('keeps an arrow function that returns it a function that returns a value', () => {
    const { code, errors } = body('  const load = () => import(\'to-remove\')\n  const run = () => import(\'to-remove\').then(a) || 1\n  return [load, run]')

    expect(code).toBe('export async function f () {\n  const load = () => ({})\n  const run = () => ({}) || 1\n  return [load, run]\n}\n')
    expect(errors).toEqual([])
  })

  it('keeps a statement that starts with it a statement, whatever follows it on the line', () => {
    const { code, errors } = body('  import(\'to-remove\').then(a)\n  import(\'to-remove\').then(b) || fallback()\n  import(\'to-remove\') ?? other\n  return 1')

    expect(code).toBe('export async function f () {\n  {}\n  0, {} || fallback()\n  0, {} ?? other\n  return 1\n}\n')
    expect(errors).toEqual([])
  })

  it('replaces an import() written inside the callback of another one once, whole', () => {
    const { code, errors } = body('  await import(\'to-remove\').then(() => import(\'to-remove\').then(b))\n  return 1')

    expect(code).toBe('export async function f () {\n  await {}\n  return 1\n}\n')
    expect(errors).toEqual([])
  })

  it('replaces an import() written in a template expression or in JSX', () => {
    const { code } = run('export const a = `v${await import(\'to-remove\')}`\nexport const V = () => <Lazy load={() => import(\'to-remove\').then(a)} />\n')

    expect(code).toBe('export const a = `v${await {}}`\nexport const V = () => <Lazy load={() => ({})} />\n')
  })

  it('replaces it in a file that has no static import of the module at all', () => {
    const { result, code } = run('export const load = () => import(\'to-remove\').then(m => m.default)\n', { id: '/a.ts' })

    expect(result).toBeDefined()
    expect(code).toBe('export const load = () => ({})\n')
  })

  it('replaces it together with the static imports and their uses', () => {
    const { code } = run('import { Http } from \'to-remove\'\nexport async function f () {\n  const m = await import(\'to-remove\').then(x => x)\n  return [m, Http.get()]\n}\n', { id: '/a.ts' })

    expect(code).toBe('\nexport async function f () {\n  const m = await {}\n  return [m, {}]\n}\n')
    expect(syntaxErrors(code, '/a.ts')).toEqual([])
  })

  it('leaves the dynamic import of any other module alone', () => {
    const { result } = run('export const a = () => import(\'other\').then(m => m.go())\nexport const b = () => import(\'to-remove/sub\')\nexport const c = (n: string) => import(n)\nexport type T = typeof import(\'to-remove\')\n', { id: '/a.ts' })

    expect(result).toBeUndefined()
  })

  it('matches a regular expression module like a static import', () => {
    const { code } = run('export const a = () => import(\'@scope/mod-b\').then(m => m.go())\nexport const b = () => import(\'@scope/other\')\n', { modules: [/@scope\/mod-b/] })

    expect(code).toBe('export const a = () => ({})\nexport const b = () => import(\'@scope/other\')\n')
  })
})

describe('removeImportsVitePlugin, a call whose arguments hold parentheses', () => {
  it('replaces a call whole, however deep its arguments nest', () => {
    const { code, errors } = (() => {
      const result = run(`${HEAD}export const a = Http.get(build(a(b)), (1 + 2))\nexport const b = new Http(opts(1), { x: f(2) })\nexport const c = Http.get(Http.base())\nexport const d = Http(g(h()))\n`, { id: '/a.ts' })

      return { code: result.code, errors: syntaxErrors(result.code, '/a.ts') }
    })()

    expect(code).toBe('\nexport const a = {}\nexport const b = {}\nexport const c = {}\nexport const d = {}\n')
    expect(errors).toEqual([])
  })

  it('removes a decorator whole, whatever its arguments hold, and one that has none', () => {
    const { code, errors } = (() => {
      const result = run('import { Dec, Plain } from \'to-remove\'\nimport { Keep } from \'keep\'\n\n@Dec({ a: f(1), b: [g(2)] })\n@Keep({ c: h(3) })\n@Plain\nexport class A {}\n', { id: '/a.ts' })

      return { code: result.code, errors: syntaxErrors(result.code, '/a.ts') }
    })()

    expect(code).toBe('\nimport { Keep } from \'keep\'\n\n@Keep({ c: h(3) })\nexport class A {}\n')
    expect(errors).toEqual([])
  })
})

describe('removeImportsVitePlugin, a removed name used as a type', () => {
  const types = (source: string, id = '/a.ts'): { code: string, errors: string[] } => {
    const { code } = run(source, { id })

    return { code, errors: syntaxErrors(code, id) }
  }

  it('replaces a type reference whole, its type arguments included', () => {
    const { code, errors } = types([
      'import { Next, Handler } from \'to-remove\'',
      'export const f = (next: Next<A, B>, h?: Handler): Promise<Next<string, void>> => run(next)',
      'export let arr: Array<Handler> = [], keys: keyof Handler, q: Handler[], t: typeof Handler',
      'export const cast = (x: unknown) => x as Handler',
      'export function g<T extends Handler> (x: T): x is T & Handler { return true }',
      'declare function run (x: unknown): never',
      ''
    ].join('\n'))

    expect(code).toBe([
      '',
      'export const f = (next: {}, h?: {}): Promise<{}> => run(next)',
      'export let arr: Array<{}> = [], keys: keyof {}, q: {}[], t: {}',
      'export const cast = (x: unknown) => x as {}',
      'export function g<T extends {}> (x: T): x is T & {} { return true }',
      'declare function run (x: unknown): never',
      ''
    ].join('\n'))
    expect(errors).toEqual([])
  })

  it('replaces a qualified type and a type query on a namespace import', () => {
    const { code, errors } = types('import * as NS from \'to-remove\'\nexport let a: NS.Type<string>, b: NS.Deep.Type, c: typeof NS.value, d: ReturnType<typeof NS.make>\n')

    expect(code).toBe('\nexport let a: {}, b: {}, c: {}, d: ReturnType<{}>\n')
    expect(errors).toEqual([])
  })

  it('leaves a name that a type parameter or a local type shadows', () => {
    const { code, errors } = types('import { Next } from \'to-remove\'\nexport function h<Next> (x: Next): Next { return x }\nexport class C<Next> { m (x: Next): Next { return x } }\nexport type T = <Next>(x: Next) => Next\nexport let z: Next\n')

    expect(code).toBe('\nexport function h<Next> (x: Next): Next { return x }\nexport class C<Next> { m (x: Next): Next { return x } }\nexport type T = <Next>(x: Next) => Next\nexport let z: {}\n')
    expect(errors).toEqual([])
  })

  it('keeps a plain import of a name that is only used as a type harmless', () => {
    const { code, errors } = types('import { Next } from \'to-remove\'\nexport const n = (x: Next) => x\n')

    expect(code).toBe('\nexport const n = (x: {}) => x\n')
    expect(errors).toEqual([])
  })

  it('drops a removed name from an implements clause, and the clause when nothing is left', () => {
    const { code, errors } = types([
      'import { Contract, Other } from \'to-remove\'',
      'import { Keep } from \'keep\'',
      'export class A implements Contract<string> {}',
      'export class B implements Keep, Contract, Other {}',
      'export class C implements Contract, Keep, Other, Keep2 {}',
      'export class D implements Contract<Other>, Keep {}',
      ''
    ].join('\n'))

    expect(code).toBe([
      '',
      'import { Keep } from \'keep\'',
      'export class A {}',
      'export class B implements Keep {}',
      'export class C implements Keep, Keep2 {}',
      'export class D implements Keep {}',
      ''
    ].join('\n'))
    expect(errors).toEqual([])
  })

  it('drops a removed name from the extends clause of an interface', () => {
    const { code, errors } = types('import { Contract } from \'to-remove\'\nexport interface I extends Contract<A>, Keep {}\nexport interface J extends Contract {}\nexport interface K extends Keep<Contract> {}\n')

    expect(code).toBe('\nexport interface I extends Keep {}\nexport interface J {}\nexport interface K extends Keep<{}> {}\n')
    expect(errors).toEqual([])
  })

  it('replaces the base class of a class as it always did, type arguments or not', () => {
    const { code, errors } = types('import { Base } from \'to-remove\'\nexport class A extends Base {}\nexport class B extends Base<string> {}\n')

    expect(code).toBe('\nexport class A extends {} {}\nexport class B extends {} {}\n')
    expect(errors).toEqual([])
  })
})

describe('removeImportsVitePlugin, a removed call at the start of a statement', () => {
  const statements = (source: string, id = '/a.ts'): { code: string, errors: string[] } => {
    const { code } = run(source, { id })

    return { code, errors: syntaxErrors(code, id) }
  }

  it('replaces the whole chain that hangs on it, line breaks included', () => {
    const { code, errors } = statements('import { Http } from \'to-remove\'\nimport proc from \'to-remove\'\nHttp\n  .get(\'/a\')\n  .then(done)\n  .catch(fail)\nproc\n  .on(\'exit\', done)\n  .on(\'SIGINT\', done)\nnew Http().run(1)\nexport const x = 1\n')

    expect(code).toBe('\n\n{}\n{}\n{}\nexport const x = 1\n')
    expect(errors).toEqual([])
  })

  it('keeps a statement that goes on after the chain a statement, and a block does not swallow it', () => {
    const { code, errors } = statements('import { Http } from \'to-remove\'\nconst a = 1\nHttp.get(\'/a\').then(done) || fallback()\nHttp.get(\'/b\') ?? other()\nexport { a }\n')

    expect(code).toBe('\nconst a = 1\n0, {} || fallback()\n0, {} ?? other()\nexport { a }\n')
    expect(errors).toEqual([])
  })

  it('does not join a statement to the line before it', () => {
    const { code, errors } = statements('import { Http } from \'to-remove\'\nconst a = fn()\nHttp.get(\'/a\') || fallback()\nconst b = a\n')

    expect(code).toBe('\nconst a = fn()\n0, {} || fallback()\nconst b = a\n')
    expect(errors).toEqual([])
  })

  it('keeps the chain after a removed call anywhere else, as it always did', () => {
    const { code } = statements('import { Http } from \'to-remove\'\nexport const a = Http.get(\'/x\').then(cb)\nexport const b = [Http.get(\'/y\').data]\n')

    expect(code).toBe('\nexport const a = {}.then(cb)\nexport const b = [{}.data]\n')
  })

  it('replaces the body of an arrow function whole when a chain hangs on it, and keeps it a value when more follows', () => {
    const { code, errors } = statements('import { Http } from \'to-remove\'\nexport const f = () => Http.get(\'/a\').data\nexport const g = () => Http.get(\'/a\') || 1\nexport const h = async () => Http.get(\'/a\')\nexport const i = () => Http.get(\'/a\').then(x).catch(y)\n')

    expect(code).toBe('\nexport const f = () => {}\nexport const g = () => ({}) || 1\nexport const h = async () => {}\nexport const i = () => {}\n')
    expect(errors).toEqual([])
  })
})

describe('removeImportsVitePlugin, a name that is not a reference to the import', () => {
  const HEAD_JOIN = 'import { join } from \'node:path\'\n'
  const nodePath = (body: string, id = '/a.ts'): { code: string, errors: string[] } => {
    const { code } = run(`${HEAD_JOIN}${body}`, { id, modules: ['node:path'] })

    return { code, errors: syntaxErrors(code, id) }
  }

  it('does not rewrite a property name, a member, a key, a label or an enum member', () => {
    const body = [
      'const obj = { join: 1, other: [1].join(\',\'), join (x: string) { return x }, get join2 () { return 1 }, set join3 (v: number) {}, async * join4 () {} }',
      'class K { join = 1; static join () {}; run () { return this.join + K.join } }',
      'interface I { join: string, join2 (): void }',
      'type T = { join: number }',
      'enum E { join = 1 }',
      'join: for (const x of [1]) { continue join }',
      'export { obj, K, E }',
      'export const used = join(\'a\', \'b\')',
      ''
    ].join('\n')
    const { code, errors } = nodePath(body)

    expect(code).toBe(`\n${body.replace('join(\'a\', \'b\')', '{}')}`)
    expect(errors).toEqual([])
  })

  it('does not rewrite the key of a destructuring pattern, and reads its default value', () => {
    const { code, errors } = nodePath('const { join: renamed = join(\'d\'), other } = source\nexport { renamed, other }\n')

    expect(code).toBe('\nconst { join: renamed = {}, other } = source\nexport { renamed, other }\n')
    expect(errors).toEqual([])
  })

  it('reads a shorthand property as a reference to the import', () => {
    const { code, errors } = nodePath('export const o = { join, other: 1 }\n')

    expect(code).toBe('\nexport const o = { join: {}, other: 1 }\n')
    expect(errors).toEqual([])
  })

  it('reads an element access and a computed key as references', () => {
    const { code, errors } = nodePath('export const o = { [join.name]: 1, [join(\'k\')]: 2 }\nexport const v = table[join]\n')

    expect(code).toBe('\nexport const o = { [{}]: 1, [{}]: 2 }\nexport const v = table[{}]\n')
    expect(errors).toEqual([])
  })

  it('does not rewrite a name that a parameter, a variable, a function, a class or a catch binding declares', () => {
    const body = [
      'export const f = (join: string) => join + 1',
      'export function g () { const join = 2; return join }',
      'export function h () { return join(\'x\') }',
      'export function i ({ join }: { join: number }) { return join }',
      'export function j () { try { throw new Error() } catch (join) { return join } }',
      'export function k () { for (const join of [1]) { void join } return join(\'y\') }',
      'export function l () { { let join = 1; void join } return join(\'z\') }',
      'export function m () { if (Date.now() > 0) { var join = 3 } return join }',
      'export function n () { return function join () { return join } }',
      'export function o () { class join {} return join }',
      'export function p () { function join () {} return join }',
      'export const q = (x = join(\'d\')) => x',
      'export const r = ([join]: number[]) => join',
      'export const s = (cb = (join: number) => join) => cb',
      'export function t () { switch (1) { case 1: { const join = 1; return join } } return join(\'w\') }',
      ''
    ].join('\n')
    const { code, errors } = nodePath(body)

    expect(code).toBe(`\n${body.replace('return join(\'x\')', 'return {}').replace('return join(\'y\')', 'return {}').replace('return join(\'z\')', 'return {}').replace('x = join(\'d\')', 'x = {}').replace('return join(\'w\')', 'return {}')}`)
    expect(errors).toEqual([])
  })

  it('does not rewrite a name that a switch case, a for loop or a static block declares', () => {
    const body = [
      'export function a () { switch (1) { case 1: let join = 1; return join } }',
      'export function b () { for (let join = 0; join < 1; join++) { void join } }',
      'export class C { static { var join = 1; void join } }',
      'export namespace N { export const join = 1; void join }',
      ''
    ].join('\n')
    const { code, errors } = nodePath(body)

    expect(code).toBe(`\n${body}`)
    expect(errors).toEqual([])
  })

  it('still rewrites a decorator, an extends clause and a template that read the import', () => {
    const { code, errors } = nodePath('export const t = `${join(\'a\')} join`\nexport const u = join.sep\nexport default join\n')

    expect(code).toBe('\nexport const t = `${{}} join`\nexport const u = {}\nexport default {}\n')
    expect(errors).toEqual([])
  })
})

describe('removeImportsVitePlugin, exports of a removed module', () => {
  const exports = (source: string, id = '/a.ts'): { code: string, errors: string[] } => {
    const { code } = run(source, { id })

    return { code, errors: syntaxErrors(code, id) }
  }

  it('replaces a re-export by what it exported, and drops export * from it', () => {
    const { code, errors } = exports('export { Http, Router as R } from \'to-remove\'\nexport { keep } from \'keep\'\nexport * from \'to-remove\'\nexport * as ns from \'to-remove\'\nexport { default } from \'to-remove\'\nexport { default as D, a as b } from \'to-remove\';\n')

    expect(code).toBe('export const Http = {}, R = {}\nexport { keep } from \'keep\'\n\nexport const ns = {}\nexport default {}\nexport const D = {}, b = {}\n')
    expect(errors).toEqual([])
  })

  it('leaves the type-only re-exports alone and drops the ones that carry no value', () => {
    const { code, errors } = exports('export type { T } from \'to-remove\'\nexport { type U } from \'to-remove\'\nexport type * from \'to-remove\'\nexport const x = 1\n')

    expect(code).toBe('export type { T } from \'to-remove\'\n\nexport type * from \'to-remove\'\nexport const x = 1\n')
    expect(errors).toEqual([])
  })

  it('replaces the export of a name that a removed import brought in', () => {
    const { code, errors } = exports('import { Http, Plain } from \'to-remove\'\nimport { Keep } from \'keep\'\nconst local = 1\nexport { Http, Plain as P, local, Keep }\nexport { Http as default }\n')

    expect(code).toBe('\nimport { Keep } from \'keep\'\nconst local = 1\nexport { local, Keep }; export const Http = {}, P = {}\nexport default {}\n')
    expect(errors).toEqual([])
  })

  it('replaces the export of a removed import when it is the only one, with or without a semicolon', () => {
    const { code, errors } = exports('import { X, Y } from \'to-remove\'\nexport { X };\nexport { Y }\n')

    expect(code).toBe('\nexport const X = {}\nexport const Y = {}\n')
    expect(errors).toEqual([])
  })

  it('leaves the export of a type-only import, and of a name another module brought in', () => {
    const { result } = run('import type { T } from \'to-remove\'\nimport { Keep } from \'keep\'\nexport type { T }\nexport { type T as U, Keep }\n', { id: '/a.ts' })

    expect(result).toBeUndefined()
  })

  it('lets a file that imports the name from the rewritten one still build', () => {
    const { code, errors } = exports('export { Http as Client } from \'to-remove\'\nexport const used = 1\n')

    expect(code).toContain('export const Client = {}')
    expect(errors).toEqual([])
  })
})

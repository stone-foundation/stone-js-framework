import ts from 'typescript'
import { removeModuleImports } from '../src/import-scan'

const REMOVED = 'to-remove'

/** The syntax errors of a source, read the way the build reads it. Empty when it parses. */
const syntaxErrors = (code: string, fileName: string): string[] =>
  (ts.transpileModule(code, { fileName, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve } }).diagnostics ?? [])
    .map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))

/** Rewrites a source, drops the modules given, and fails the test when what comes out does not parse. */
const rewrite = (source: string, modules: string[] = [REMOVED], fileName = 'a.ts'): string => {
  const result = removeModuleImports(source, fileName, specifier => modules.includes(specifier))

  if (result === undefined) throw new Error('the source could not be rewritten')
  expect(syntaxErrors(result, fileName)).toEqual([])

  return result
}

describe('removeModuleImports, what it returns', () => {
  it('returns the source itself when it holds nothing to remove', () => {
    const source = 'import { a } from \'keep\'\nexport const b = a\n'

    expect(removeModuleImports(source, 'a.ts', () => false)).toBe(source)
  })

  it('returns the source itself when only type-only imports name the module', () => {
    const source = 'import type { T } from \'to-remove\'\nexport const a = 1\n'

    expect(removeModuleImports(source, 'a.ts', specifier => specifier === REMOVED)).toBe(source)
  })

  it('returns undefined for a source that does not parse', () => {
    expect(removeModuleImports('import { a } from \'to-remove\'\nconst = (', 'a.ts', () => true)).toBeUndefined()
  })

  it('returns undefined for a source that already holds the placeholder code points', () => {
    expect(removeModuleImports('import a from \'to-remove\'\nexport const x = \'\uE000\'\n', 'a.ts', () => true)).toBeUndefined()
  })

  it('returns undefined when what comes out of the rewrite would not parse, rather than a guess', () => {
    // `import Alias = NS.Inner` is not an expression: a stub cannot stand where `NS` is.
    expect(removeModuleImports('import { NS } from \'to-remove\'\nimport Alias = NS.Inner\nexport { Alias }\n', 'a.ts', () => true)).toBeUndefined()
  })

  it('reads a JavaScript file, a JSX file and a TypeScript file by their names', () => {
    expect(rewrite('import { A } from \'to-remove\'\nexport const a = new A()\n', [REMOVED], 'a.js')).toBe('\nexport const a = {}\n')
    expect(rewrite('import { A } from \'to-remove\'\nexport const a = <div>{A.name}</div>\n', [REMOVED], 'a.jsx')).toBe('\nexport const a = <div>{{}}</div>\n')
    expect(rewrite('import { A } from \'to-remove\'\nexport const a = A as unknown as string\n', [REMOVED], 'a.ts')).toBe('\nexport const a = {} as unknown as string\n')
  })
})

describe('removeModuleImports, static imports', () => {
  it('removes a default import, a namespace import and named imports, and rewrites what they bound', () => {
    const source = [
      'import Default from \'to-remove\'',
      'import * as All from \'to-remove\'',
      'import { A, B } from \'to-remove\'',
      'export const x = [Default.a, All.b(), new A(), B]',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('\n\n\nexport const x = [{}, {}, {}, {}]\n')
  })

  it('binds the local name of an alias, never the name it was exported under', () => {
    expect(rewrite('import { Another as Renamed, Same, default as Def } from \'to-remove\'\nexport const x = [Renamed, Another, Same, Def]\n'))
      .toBe('\nexport const x = [{}, Another, {}, {}]\n')
  })

  it('reads a default import and what comes after it', () => {
    expect(rewrite('import Default, { A as B, C } from \'to-remove\'\nexport const x = [Default, B, C, A]\n')).toBe('\nexport const x = [{}, {}, {}, A]\n')
    expect(rewrite('import Default, * as NS from \'to-remove\'\nexport const x = [Default, NS]\n')).toBe('\nexport const x = [{}, {}]\n')
  })

  it('removes a side-effect import, with either quote, with or without a semicolon', () => {
    expect(rewrite('import \'to-remove\'\nimport "to-remove";\nexport const a = 1\n')).toBe('\n\nexport const a = 1\n')
  })

  it('removes an import that carries attributes whole', () => {
    expect(rewrite('import data from \'to-remove\' with { type: \'json\' }\nexport const a = data\n')).toBe('\nexport const a = {}\n')
  })

  it('removes an import whose clause spans several lines and holds comments', () => {
    expect(rewrite('import {\n  A, // first\n  B /* second */\n} from \'to-remove\'\nexport const x = [A, B]\n')).toBe('\nexport const x = [{}, {}]\n')
  })

  it('removes the statement and its own semicolon only, never the one of the next line', () => {
    expect(rewrite('import { A } from \'to-remove\'\n;[1].forEach(f)\nexport const a = A\n')).toBe('\n;[1].forEach(f)\nexport const a = {}\n')
    expect(rewrite('import { A } from \'to-remove\';\nexport const a = A\n')).toBe('\nexport const a = {}\n')
  })

  it('leaves a type-only import alone, and removes a value import that names types too', () => {
    const source = [
      'import type { T } from \'to-remove\'',
      'import { type U, V } from \'to-remove\'',
      'export const x: T = V as U',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('import type { T } from \'to-remove\'\n\nexport const x: T = {} as U\n')
  })

  it('matches a module by what the caller says it is, whatever the specifier', () => {
    expect(rewrite('import { a } from \'a\'\nimport { b } from \'b\'\nimport { c } from \'c\'\nexport const x = [a, b, c]\n', ['a', 'c'])).toBe('\nimport { b } from \'b\'\n\nexport const x = [{}, b, {}]\n')
  })

  it('rewrites what every import of the module brought in, whichever statement it came from', () => {
    expect(rewrite('import { A } from \'to-remove\'\nexport const a = A\nimport { B } from \'to-remove\'\nexport const b = B\n')).toBe('\nexport const a = {}\n\nexport const b = {}\n')
  })

  it('does not take the end of another identifier for a removed one', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nexport const x = [MyHttp, Http2, $Http, Http, a.Http]\n')).toBe('\nexport const x = [MyHttp, Http2, $Http, {}, a.Http]\n')
  })

  it('reads a name with a dollar sign', () => {
    expect(rewrite('import { $http } from \'to-remove\'\nexport const x = $http.get(1)\n')).toBe('\nexport const x = {}\n')
  })

  it('leaves text that only names the import alone', () => {
    const source = [
      'import { Http } from \'to-remove\'',
      '// Http.get() in a comment',
      'export const a = \'Http.get()\'',
      'export const b = `Http.get() ${Http.get()}`',
      'export const c = /Http/.test(\'Http\')',
      'export const d = <p>Http.get()</p>',
      ''
    ].join('\n')

    expect(rewrite(source, [REMOVED], 'a.tsx')).toBe([
      '',
      '// Http.get() in a comment',
      'export const a = \'Http.get()\'',
      'export const b = `Http.get() ${{}}`',
      'export const c = /Http/.test(\'Http\')',
      'export const d = <p>Http.get()</p>',
      ''
    ].join('\n'))
  })

  it('removes the empty statements that the removal leaves', () => {
    expect(rewrite('import { A } from \'to-remove\'\nconst a = 1\n ;\nexport { a }\n')).toBe('\nconst a = 1\n\nexport { a }\n')
  })
})

describe('removeModuleImports, the uses of a removed name', () => {
  it('replaces a call, a call on a member, a new, a member access and a plain use', () => {
    const source = [
      'import { Http, Box } from \'to-remove\'',
      'export const a = Http(1)',
      'export const b = Http.get(2)',
      'export const c = new Http(3)',
      'export const d = new Http.Server(4)',
      'export const e = Http.port',
      'export const f = Http',
      'export const g = Box.create<number>(1)',
      'export const h = new Box<string>()',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe([
      '',
      'export const a = {}',
      'export const b = {}',
      'export const c = {}',
      'export const d = {}',
      'export const e = {}',
      'export const f = {}',
      'export const g = {}<number>(1)',
      'export const h = new {}<string>()',
      ''
    ].join('\n'))
  })

  it('replaces a call whole, however deep its arguments nest', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nexport const a = Http.get(f(g(h(1)), [2, (3)]), { k: (4) }) + 1\n')).toBe('\nexport const a = {} + 1\n')
  })

  it('turns a comparison with the name into a comparison with undefined', () => {
    expect(rewrite('import { Evt } from \'to-remove\'\nexport const a = (v: unknown) => [v == Evt, v != Evt, v === Evt, v !== Evt]\n'))
      .toBe('\nexport const a = (v: unknown) => [v === undefined, v !== undefined, v === undefined, v !== undefined]\n')
  })

  it('replaces a name that stands next to any other operator as a plain value', () => {
    expect(rewrite('import { Evt } from \'to-remove\'\nexport const a = (v: number) => [v < Evt, v + Evt, Evt > v, v === Evt.id]\n')).toBe('\nexport const a = (v: number) => [v < {}, v + {}, {} > v, v === {}]\n')
  })

  it('keeps an arrow function that returns a removed call a function that returns a value', () => {
    const source = [
      'import { Server } from \'to-remove\'',
      'export const a = () => Server.log(1)',
      'export const b = (e: Evt) => e',
      'export const c = () => Server.log(1) || 1',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('\nexport const a = () => {}\nexport const b = (e: Evt) => e\nexport const c = () => ({}) || 1\n')
  })

  it('reads the expressions of a template and of JSX', () => {
    expect(rewrite('import { Cfg } from \'to-remove\'\nexport const a = `${Cfg.get()}`\nexport const b = <p title={Cfg.title}>{Cfg.body}</p>\n', [REMOVED], 'a.tsx'))
      .toBe('\nexport const a = `${{}}`\nexport const b = <p title={{}}>{{}}</p>\n')
  })

  it('leaves the tag of a JSX element alone, as it cannot hold an object', () => {
    expect(rewrite('import { Box } from \'to-remove\'\nexport const a = <Box.Inner x={Box.x} />\nexport const b = <Box />\n', [REMOVED], 'a.tsx'))
      .toBe('\nexport const a = <Box.Inner x={{}} />\nexport const b = <Box />\n')
  })

  it('removes a decorator from a removed module, whatever its arguments hold, and one that has none', () => {
    const source = [
      'import { Service, Plain } from \'to-remove\'',
      '@Service({ a: (1), b: [f(2)] })',
      '@Plain',
      'export class A {',
      '  @Plain method () {}',
      '}',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('\nexport class A {\n  method () {}\n}\n')
  })

  it('reads a decorator that is written in parentheses as a plain use', () => {
    expect(rewrite('import { Plain } from \'to-remove\'\n@(Plain)\nexport class A {}\n')).toBe('\n@({})\nexport class A {}\n')
  })

  it('removes a decorator that is read through a namespace import', () => {
    expect(rewrite('import * as S from \'to-remove\'\n@S.Service({ a: 1 })\nexport class A {}\n')).toBe('\nexport class A {}\n')
  })
})

describe('removeModuleImports, the dynamic import of a removed module', () => {
  it('replaces the call and the chain hung on it, whatever the callbacks hold', () => {
    const source = [
      'export function a () {',
      '  import(\'to-remove\').then(m => m.run(1, (2)))',
      '  import(\'to-remove\').then(f).catch(g).finally(h)',
      '  import("to-remove")?.then(f)',
      '}',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('export function a () {\n  {}\n  {}\n  {}\n}\n')
  })

  it('replaces an import() that is awaited, assigned or returned', () => {
    const source = [
      'export async function a () {',
      '  const m = await import(\'to-remove\')',
      '  const n = import(\'to-remove\')',
      '  return import(\'to-remove\')',
      '}',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe('export async function a () {\n  const m = await {}\n  const n = {}\n  return {}\n}\n')
  })

  it('keeps an arrow function that returns it a function that returns a value', () => {
    expect(rewrite('export const a = () => import(\'to-remove\')\nexport const b = () => import(\'to-remove\').then(f)\n')).toBe('export const a = () => ({})\nexport const b = () => ({})\n')
  })

  it('replaces one that is written inside the callback of another, once, whole', () => {
    expect(rewrite('export const a = () => { import(\'to-remove\').then(() => import(\'to-remove\').then(f)) }\n')).toBe('export const a = () => { {} }\n')
  })

  it('replaces it in a template expression or in JSX, and in a file with no static import of the module', () => {
    expect(rewrite('export const a = `${import(\'to-remove\')}`\nexport const b = <p>{import(\'to-remove\')}</p>\n', [REMOVED], 'a.tsx')).toBe('export const a = `${{}}`\nexport const b = <p>{{}}</p>\n')
  })

  it('leaves the dynamic import of any other module alone, and one whose specifier is not a string', () => {
    const source = 'export const a = import(\'keep\')\nexport const b = import(name)\nexport const c = import(`to-${x}`)\n'

    expect(removeModuleImports(source, 'a.ts', specifier => specifier === REMOVED)).toBe(source)
  })

  it('reads a template specifier that has no expression', () => {
    expect(rewrite('export const a = import(`to-remove`)\n')).toBe('export const a = {}\n')
  })

  it('replaces it together with the static imports and their uses', () => {
    expect(rewrite('import { A } from \'to-remove\'\nexport const x = [A, import(\'to-remove\').then(f)]\n')).toBe('\nexport const x = [{}, {}]\n')
  })
})

describe('removeModuleImports, a removed name used as a type', () => {
  it('replaces a type reference whole, its type arguments included', () => {
    const source = [
      'import { Next, Handler } from \'to-remove\'',
      'export const f = (next: Next<A, B>, h?: Handler): Promise<Next<string, void>> => run(next)',
      'export let arr: Array<Handler> = [], keys: keyof Handler, q: Handler[], t: typeof Handler',
      'export const cast = (x: unknown) => x as Handler',
      'export function g<T extends Handler> (x: T): x is T & Handler { return true }',
      'declare function run (x: unknown): never',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe([
      '',
      'export const f = (next: {}, h?: {}): Promise<{}> => run(next)',
      'export let arr: Array<{}> = [], keys: keyof {}, q: {}[], t: {}',
      'export const cast = (x: unknown) => x as {}',
      'export function g<T extends {}> (x: T): x is T & {} { return true }',
      'declare function run (x: unknown): never',
      ''
    ].join('\n'))
  })

  it('replaces a qualified type and a type query on a namespace import', () => {
    expect(rewrite('import * as NS from \'to-remove\'\nexport let a: NS.Type<string>, b: NS.Deep.Type, c: typeof NS.value, d: ReturnType<typeof NS.make>\n'))
      .toBe('\nexport let a: {}, b: {}, c: {}, d: ReturnType<{}>\n')
  })

  it('leaves a name that a type parameter or a local type declares again', () => {
    const source = 'import { Next } from \'to-remove\'\nexport function h<Next> (x: Next): Next { return x }\nexport class C<Next> { m (x: Next): Next { return x } }\nexport type T = <Next>(x: Next) => Next\nexport interface I<Next> { m (x: Next): Next }\nexport const k = class<Next> { m (x: Next): Next { return x } }\nexport let z: Next\n'

    expect(rewrite(source)).toBe(source.replace('import { Next } from \'to-remove\'', '').replace('z: Next', 'z: {}'))
  })

  it('drops a removed name from an implements clause, and the clause when nothing is left', () => {
    const source = [
      'import { Contract, Other } from \'to-remove\'',
      'import { Keep } from \'keep\'',
      'export class A implements Contract<string> {}',
      'export class B implements Keep, Contract, Other {}',
      'export class C implements Contract, Keep, Other, Keep2 {}',
      'export class D implements Contract<Other>, Keep {}',
      'export class E implements Keep, Contract {}',
      ''
    ].join('\n')

    expect(rewrite(source)).toBe([
      '',
      'import { Keep } from \'keep\'',
      'export class A {}',
      'export class B implements Keep {}',
      'export class C implements Keep, Keep2 {}',
      'export class D implements Keep {}',
      'export class E implements Keep {}',
      ''
    ].join('\n'))
  })

  it('drops a removed name from the extends clause of an interface', () => {
    expect(rewrite('import { Contract } from \'to-remove\'\nexport interface I extends Contract<A>, Keep {}\nexport interface J extends Contract {}\nexport interface K extends Keep<Contract> {}\n'))
      .toBe('\nexport interface I extends Keep {}\nexport interface J {}\nexport interface K extends Keep<{}> {}\n')
  })

  it('replaces the base class of a class, type arguments or not', () => {
    expect(rewrite('import { Base } from \'to-remove\'\nexport class A extends Base {}\nexport class B extends Base<string> {}\nexport class C extends Keep {}\nexport class D extends Keep implements Base {}\n'))
      .toBe('\nexport class A extends {} {}\nexport class B extends {} {}\nexport class C extends Keep {}\nexport class D extends Keep {}\n')
  })

  it('tells an interface nested in a class from the class around it', () => {
    expect(rewrite('import { Base } from \'to-remove\'\nexport class A extends Base { m () { interface I extends Base {} return 1 } }\n'))
      .toBe('\nexport class A extends {} { m () { interface I {} return 1 } }\n')
  })
})

describe('removeModuleImports, a removed call at the start of a statement', () => {
  it('replaces the whole chain that hangs on it, line breaks included', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nimport proc from \'to-remove\'\nHttp\n  .get(\'/a\')\n  .then(done)\n  .catch(fail)\nproc\n  .on(\'exit\', done)\n  .on(\'SIGINT\', done)\nnew Http().run(1)\nexport const x = 1\n'))
      .toBe('\n\n{}\n{}\n{}\nexport const x = 1\n')
  })

  it('climbs through a property, an element access, a call and a non-null assertion, and leaves a parenthesised start valid', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nHttp.a.b[0](1)!.c;\n(Http.get(1)).then(f)\nexport const x = 1\n')).toBe('\n{};\n({}).then(f)\nexport const x = 1\n')
  })

  it('keeps a statement that goes on after the chain a statement', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nconst a = 1\nHttp.get(\'/a\').then(done) || fallback()\nHttp.get(\'/b\') ?? other()\nexport { a }\n'))
      .toBe('\nconst a = 1\n0, {} || fallback()\n0, {} ?? other()\nexport { a }\n')
  })

  it('does not join a statement to the line before it', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nconst a = fn()\nHttp.get(\'/a\') || fallback()\nconst b = a\n')).toBe('\nconst a = fn()\n0, {} || fallback()\nconst b = a\n')
  })

  it('keeps the chain after a removed call anywhere else', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nexport const a = Http.get(\'/x\').then(cb)\nexport const b = [Http.get(\'/y\').data]\n')).toBe('\nexport const a = {}.then(cb)\nexport const b = [{}.data]\n')
  })

  it('replaces the body of an arrow function whole when a chain hangs on it, and keeps it a value when more follows', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nexport const f = () => Http.get(\'/a\').data\nexport const g = () => Http.get(\'/a\') || 1\nexport const h = async () => Http.get(\'/a\')\nexport const i = () => Http.get(\'/a\').then(x).catch(y)\n'))
      .toBe('\nexport const f = () => {}\nexport const g = () => ({}) || 1\nexport const h = async () => {}\nexport const i = () => {}\n')
  })

  it('takes the semicolon of a statement that is the body of an if, an else, a do and a loop', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nif (a) Http.get(1); else Http.get(2);\ndo Http.get(3); while (b)\nwhile (c) Http.get(4);\nlabel: Http.get(5);\nexport const z = 1\n'))
      .toBe('\nif (a) {} else {}\ndo {} while (b)\nwhile (c) {}\nlabel: {}\nexport const z = 1\n')
  })

  it('keeps the semicolon of a statement in a block, a file or a switch clause', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nHttp.get(1);\nswitch (a) { case 1: Http.get(2); break; default: Http.get(3); }\n{ Http.get(4); }\nexport const z = 1\n'))
      .toBe('\n{};\nswitch (a) { case 1: {}; break; default: {}; }\n{ {}; }\nexport const z = 1\n')
  })

  it('does the same in a block, a branch and a loop body', () => {
    expect(rewrite('import { Http } from \'to-remove\'\nif (a) Http.get(1).then(f)\nelse Http.get(2).then(g)\nfor (const x of y) Http.get(x).then(h)\n{ Http.get(3).then(i) }\nexport const z = 1\n'))
      .toBe('\nif (a) {}\nelse {}\nfor (const x of y) {}\n{ {} }\nexport const z = 1\n')
  })
})

describe('removeModuleImports, a name that is not a reference to the import', () => {
  const HEAD = 'import { join } from \'node:path\'\n'
  const nodePath = (body: string, fileName = 'a.ts'): string => rewrite(`${HEAD}${body}`, ['node:path'], fileName)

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

    expect(nodePath(body)).toBe(`\n${body.replace('join(\'a\', \'b\')', '{}')}`)
  })

  it('does not rewrite the key of a destructuring pattern, and reads its default value', () => {
    expect(nodePath('const { join: renamed = join(\'d\'), other } = source\nexport { renamed, other }\n')).toBe('\nconst { join: renamed = {}, other } = source\nexport { renamed, other }\n')
  })

  it('reads a shorthand property as a reference to the import', () => {
    expect(nodePath('export const o = { join, other: 1 }\n')).toBe('\nexport const o = { join: {}, other: 1 }\n')
  })

  it('leaves a shorthand property that a declaration around it shadows, and one with a default', () => {
    expect(nodePath('export const f = (join: number) => ({ join })\nexport let a: number, b: number\n;({ join = 1, a } = {} as any)\n')).toBe('\nexport const f = (join: number) => ({ join })\nexport let a: number, b: number\n;({ join = 1, a } = {} as any)\n')
  })

  it('reads an element access and a computed key as references', () => {
    expect(nodePath('export const o = { [join.name]: 1, [join(\'k\')]: 2 }\nexport const v = table[join]\n')).toBe('\nexport const o = { [{}]: 1, [{}]: 2 }\nexport const v = table[{}]\n')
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
      'export function m () { if (Date.now() > 0) { var join = 3; void join } return join }',
      'export function n () { return function join () { return join } }',
      'export function o () { class join {} return join }',
      'export function p () { function join () {} return join }',
      'export const q = (x = join(\'d\')) => x',
      'export const r = ([join]: number[]) => join',
      'export const s = (cb = (join: number) => join) => cb',
      'export function t () { switch (1) { case 1: { const join = 1; return join } } return join(\'w\') }',
      ''
    ].join('\n')

    expect(nodePath(body)).toBe(`\n${body.replace('return join(\'x\')', 'return {}').replace('return join(\'y\')', 'return {}').replace('return join(\'z\')', 'return {}').replace('x = join(\'d\')', 'x = {}').replace('return join(\'w\')', 'return {}')}`)
  })

  it('does not rewrite a name that a switch case, a for loop, a class expression, a static block or a namespace declares', () => {
    const body = [
      'export function a () { switch (1) { case 1: let join = 1; return join } }',
      'export function b () { for (let join = 0; join < 1; join++) { void join } }',
      'export class C { static { var join = 1; void join } }',
      'export namespace N { export const join = 1; void join }',
      'export namespace M { import join = Other.thing; void join }',
      'export const D = class join { m () { return join } }',
      'export function e () { enum join { a } return join }',
      'export function f () { type join = number; const x: join = 1; return x }',
      'export function g () { interface join { a: number } return 1 }',
      'export function h () { namespace join { export const a = 1 } return join }',
      'export function i () { for (const join in {}) { void join } for (var join2 = 0; join2 < 1; join2++) {} }',
      'export function j (this: void, ...join: number[]) { return join }',
      'export function k<join> (x: join) { return x }',
      'export function l () { const { a: { join } } = { a: { join: 1 } }; return join }',
      'export function m () { const [, ...join] = [1, 2]; return join }',
      'export const n = function * () { var join = 1; return join }',
      ''
    ].join('\n')

    expect(nodePath(body)).toBe(`\n${body}`)
  })

  it('reads a name in a for loop that declares others, and in a catch clause without a binding', () => {
    expect(nodePath('export function a () { for (;;) { return join(\'f\') } }\nexport function b () { for (var i = 0; i < 1; i++) { void join } }\nexport function c () { for (const k in {}) { void k; void join } }\nexport function d () { try { run() } catch { return join(\'c\') } }\nexport function e () { if (a) { var other = 1; void other; void join } }\n'))
      .toBe('\nexport function a () { for (;;) { return {} } }\nexport function b () { for (var i = 0; i < 1; i++) { void {} } }\nexport function c () { for (const k in {}) { void k; void {} } }\nexport function d () { try { run() } catch { return {} } }\nexport function e () { if (a) { var other = 1; void other; void {} } }\n')
  })

  it('reads a name that only a block further in declares as a reference', () => {
    expect(nodePath('export function a () { { const join = 1; void join } return join(\'a\') }\n')).toBe('\nexport function a () { { const join = 1; void join } return {} }\n')
  })

  it('still rewrites what the declaration of another name leaves, and export default', () => {
    expect(nodePath('export const t = `${join(\'a\')} join`\nexport const u = join.sep\nexport default join\n')).toBe('\nexport const t = `${{}} join`\nexport const u = {}\nexport default {}\n')
  })
})

describe('removeModuleImports, exports of a removed module', () => {
  it('replaces a re-export by what it exported, and drops export * from it', () => {
    expect(rewrite('export { Http, Router as R } from \'to-remove\'\nexport { keep } from \'keep\'\nexport * from \'to-remove\'\nexport * as ns from \'to-remove\'\nexport { default } from \'to-remove\'\nexport { default as D, a as b } from \'to-remove\';\n'))
      .toBe('export const Http = {}, R = {}\nexport { keep } from \'keep\'\n\nexport const ns = {}\nexport default {}\nexport const D = {}, b = {}\n')
  })

  it('leaves the type-only re-exports alone and drops the ones that carry no value', () => {
    expect(rewrite('export type { T } from \'to-remove\'\nexport { type U } from \'to-remove\'\nexport type * from \'to-remove\'\nexport const x = 1\n'))
      .toBe('export type { T } from \'to-remove\'\n\nexport type * from \'to-remove\'\nexport const x = 1\n')
  })

  it('replaces the export of a name that a removed import brought in', () => {
    expect(rewrite('import { Http, Plain } from \'to-remove\'\nimport { Keep } from \'keep\'\nconst local = 1\nexport { Http, Plain as P, local, Keep }\nexport { Http as default }\n'))
      .toBe('\nimport { Keep } from \'keep\'\nconst local = 1\nexport { local, Keep }; export const Http = {}, P = {}\nexport default {}\n')
  })

  it('replaces the export of a removed import when it is the only one, with or without a semicolon', () => {
    expect(rewrite('import { X, Y } from \'to-remove\'\nexport { X };\nexport { Y }\n')).toBe('\nexport const X = {}\nexport const Y = {}\n')
  })

  it('leaves the export of a type-only import, and of a name another module brought in', () => {
    const source = 'import type { T } from \'to-remove\'\nimport { Keep } from \'keep\'\nexport type { T }\nexport { type T as U, Keep }\n'

    expect(removeModuleImports(source, 'a.ts', specifier => specifier === REMOVED)).toBe(source)
  })

  it('replaces the export of a name whose export name cannot be declared by a stub', () => {
    // `export { A as "a-b" }` names an export that is not an identifier: it is dropped, not stubbed.
    expect(rewrite('import { A } from \'to-remove\'\nexport { A as "a-b" }\nexport const x = 1\n')).toBe('\n\nexport const x = 1\n')
  })

  it('exports one stub for the names of a clause, and a default next to them', () => {
    expect(rewrite('export { a, default, b as c } from \'to-remove\'\n')).toBe('export const a = {}, c = {}; export default {}\n')
  })
})

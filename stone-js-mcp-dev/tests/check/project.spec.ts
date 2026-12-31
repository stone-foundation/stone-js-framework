import { join } from 'node:path'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { readProject } from '../../src/check/project'
import { makeProject, removeProjects } from './support/project'

const decorated = '@StoneApp({ name: "x" })\nexport class Application {}\n'

afterEach(removeProjects)

describe('readProject: package.json', () => {
  it('reads the scripts, and the dependencies of every kind', () => {
    const root = makeProject({
      'package.json': {
        scripts: { test: 'stone test', dev: 'stone dev', broken: 1 },
        dependencies: { '@stone-js/core': '^0.8.20' },
        devDependencies: { vitest: '^4.0.0' },
        peerDependencies: { react: '^19.0.0' }
      }
    })

    expect(readProject(root).packageJson).toEqual({
      scripts: { test: 'stone test', dev: 'stone dev' },
      dependencies: { '@stone-js/core': '^0.8.20', vitest: '^4.0.0', react: '^19.0.0' }
    })
  })

  it('has none when the project has no package.json, or one that is not JSON, or is an array', () => {
    expect(readProject(makeProject({})).packageJson).toBeUndefined()
    expect(readProject(makeProject({ 'package.json': '{ not json' })).packageJson).toBeUndefined()
    expect(readProject(makeProject({ 'package.json': '[]' })).packageJson).toBeUndefined()
  })

  it('has empty maps when the manifest declares neither scripts nor dependencies', () => {
    expect(readProject(makeProject({ 'package.json': {} })).packageJson).toEqual({ scripts: {}, dependencies: {} })
    expect(readProject(makeProject({ 'package.json': { scripts: 'nope' } })).packageJson).toEqual({ scripts: {}, dependencies: {} })
  })
})

describe('readProject: tsconfig.json', () => {
  it('reads the flag the file sets', () => {
    const root = makeProject({ 'tsconfig.json': { compilerOptions: { experimentalDecorators: true } } })

    expect(readProject(root).tsconfig).toEqual({ path: join(root, 'tsconfig.json'), experimentalDecorators: true, determined: true })
  })

  it('reads a file the way TypeScript does: comments and trailing commas included, strings left alone', () => {
    const root = makeProject({
      'tsconfig.json': `{
        // decorators are typed with the legacy signatures
        "compilerOptions": {
          /* the flag */ "experimentalDecorators": true,
          "paths": { "@/*": ["./app/*"], "weird//key": ["x"] },
        },
        "include": ["app",],
      }`
    })

    expect(readProject(root).tsconfig?.experimentalDecorators).toBe(true)
  })

  it('reads a file that ends in a comment with no newline after it, and one that ends in an open comment or string', () => {
    const closed = makeProject({ 'tsconfig.json': '{ "compilerOptions": { "experimentalDecorators": true } } // done' })
    const open = makeProject({ 'tsconfig.json': '{ "compilerOptions": { "experimentalDecorators": true } } /* never closed' })
    const dangling = makeProject({ 'tsconfig.json': '{ "note": "ends with a backslash \\' })

    expect(readProject(closed).tsconfig?.experimentalDecorators).toBe(true)
    expect(readProject(open).tsconfig?.experimentalDecorators).toBe(true)
    expect(readProject(dangling).tsconfig).toBeUndefined()
  })

  it('keeps a quote that is escaped inside a string from ending the string', () => {
    const root = makeProject({ 'tsconfig.json': '{ "note": "say \\"// not a comment\\"", "compilerOptions": { "experimentalDecorators": false } }' })

    expect(readProject(root).tsconfig).toMatchObject({ experimentalDecorators: false, determined: true })
  })

  it('follows a local `extends`, and lets the file that extends override it', () => {
    const base = makeProject({
      'base.json': { compilerOptions: { experimentalDecorators: true } },
      'tsconfig.json': { extends: './base' },
      'off/tsconfig.json': { extends: '../base.json', compilerOptions: { experimentalDecorators: false } }
    })

    expect(readProject(base).tsconfig).toMatchObject({ experimentalDecorators: true, determined: true })
    expect(readProject(join(base, 'off')).tsconfig).toMatchObject({ experimentalDecorators: false, determined: true })
  })

  it('reads the last of several bases first, as TypeScript does', () => {
    const root = makeProject({
      'a.json': { compilerOptions: { experimentalDecorators: false } },
      'b.json': { compilerOptions: { experimentalDecorators: true } },
      'tsconfig.json': { extends: ['./a.json', './b.json'] }
    })

    expect(readProject(root).tsconfig).toMatchObject({ experimentalDecorators: true, determined: true })
  })

  it('says the answer is not determined when a base lives in a package, rather than guessing the flag is off', () => {
    const root = makeProject({ 'tsconfig.json': { extends: '@tsconfig/node20/tsconfig.json' } })

    expect(readProject(root).tsconfig).toMatchObject({ experimentalDecorators: undefined, determined: false })
  })

  it('says the answer is not determined when a local base is missing, and stops on a loop', () => {
    const missing = makeProject({ 'tsconfig.json': { extends: './nowhere.json' } })
    const loop = makeProject({ 'tsconfig.json': { extends: './other.json' }, 'other.json': { extends: './tsconfig.json' } })

    expect(readProject(missing).tsconfig?.determined).toBe(false)
    expect(readProject(loop).tsconfig?.determined).toBe(false)
  })

  it('has none when the project has no tsconfig.json, or one that is not JSON', () => {
    expect(readProject(makeProject({})).tsconfig).toBeUndefined()
    expect(readProject(makeProject({ 'tsconfig.json': '{ nope' })).tsconfig).toBeUndefined()
  })

  it('leaves the flag unset, and determined, when the file does not mention it', () => {
    const root = makeProject({ 'tsconfig.json': { compilerOptions: { strict: true } } })

    expect(readProject(root).tsconfig).toMatchObject({ experimentalDecorators: undefined, determined: true })
  })
})

describe('readProject: sources', () => {
  it('lists the TypeScript files that use decorator syntax, in app and in src', () => {
    const root = makeProject({
      'app/Application.ts': decorated,
      'src/handlers/Home.tsx': 'class Home { @Get("/") index () {} }\n',
      'app/plain.ts': 'export const a = 1\n',
      'app/models/User.ts': 'export class User { constructor (readonly id: string) {} }\n'
    })

    expect(readProject(root).decoratedFiles).toEqual(['app/Application.ts', 'src/handlers/Home.tsx'])
  })

  it('does not take a decorator in a comment or in a string for the real thing', () => {
    const root = makeProject({
      'app/a.ts': '// @NodeHttp() is used to enable the adapter\nexport const a = 1\n',
      'app/b.ts': '/**\n * Use @Get("/") to declare a route.\n */\nexport const b = 1\n',
      'app/c.ts': 'export const c = \'@Get("/")\'\nexport const d = "@Post(\\"/x\\")"\nexport const e = `@Put("/y")`\n',
      'app/d.ts': 'const mail = "evens@stone.dev (hello)"\n'
    })

    expect(readProject(root).decoratedFiles).toEqual([])
  })

  it('keeps reading code after a comment, a string and an unterminated one', () => {
    const root = makeProject({
      'app/a.ts': '/* open */ // line\nconst s = "a // b"\n@Controller("/x")\nclass C {}\n',
      'app/b.ts': 'const s = "never closed\n@Controller("/x")\nclass C {}\n',
      'app/c.ts': '/* never closed\n@Controller("/x")\n'
    })

    expect(readProject(root).decoratedFiles).toEqual(['app/a.ts', 'app/b.ts'])
  })

  it('does not look for decorators in JavaScript, where the syntax is another build\'s business', () => {
    expect(readProject(makeProject({ 'app/a.js': decorated })).decoratedFiles).toEqual([])
  })

  it('finds the files that import reflect-metadata, in either import form, and not one that names it in a string', () => {
    const root = makeProject({
      'app/a.ts': "import 'reflect-metadata'\n",
      'app/b.ts': 'import Reflect from "reflect-metadata"\nexport const b = 1\n',
      'app/c.js': "import 'reflect-metadata'\n",
      'app/d.ts': "export const note = \"import 'reflect-metadata'\"\n"
    })

    expect(readProject(root).reflectMetadataFiles).toEqual(['app/a.ts', 'app/b.ts', 'app/c.js'])
  })

  it.each([
    ["import 'reflect-metadata'", true],
    ['import "reflect-metadata"', true],
    ["import 'reflect-metadata';", true],
    ["import x from 'reflect-metadata'", true],
    ["import * as Reflect from 'reflect-metadata'", true],
    ["import { a, b } from \"reflect-metadata\"", true],
    ["import {\n  a,\n  b\n} from 'reflect-metadata'", true],
    ["  \t import 'reflect-metadata'", true],
    ["export const a = 1\n\nimport 'reflect-metadata'", true],
    ["import x from 'other'\nimport 'reflect-metadata'", true],
    ["import {a}\nimport b from 'reflect-metadata'", true],
    ["import  x  from  'reflect-metadata'", true],
    ["import 'reflect-metadata\"", true],
    ["import x from 'other'", false],
    ["import x from 'reflect-metadata-extra'", false],
    ["import 'reflect-metadat'", false],
    ["const a = 1; import 'reflect-metadata'", false],
    ["a import 'reflect-metadata'", false],
    ['// import \'reflect-metadata\'', false],
    ["import x; from 'reflect-metadata'", false],
    ["important 'reflect-metadata'", false],
    ["import'reflect-metadata'", false],
    ["import x from'reflect-metadata'", false],
    ["import from 'reflect-metadata'", false],
    ["import 'reflect-metadata", false],
    ['', false]
  ])('tells whether %j imports reflect-metadata', (source, imports) => {
    const root = makeProject({ 'app/a.ts': source })

    expect(readProject(root).reflectMetadataFiles).toEqual(imports ? ['app/a.ts'] : [])
  })

  it.each([
    ['blank lines', '\n'.repeat(100_000)],
    ['indented blank lines', ' \n'.repeat(50_000)],
    ['lines that open an import and never close it', 'import x\n'.repeat(50_000)],
    ['an import followed by a wall of spaces', `import ${' '.repeat(50_000)}`],
    ['imports and spaces', `${'import x\n'.repeat(25_000)}${' '.repeat(25_000)}`]
  ])('reads a file of %s without backtracking over it, and still finds the import at its end', (_label, filler) => {
    const root = makeProject({ 'app/hostile.ts': filler, 'app/real.ts': `${filler}\nimport 'reflect-metadata'\n` })

    const started = performance.now()
    const { reflectMetadataFiles } = readProject(root)

    expect(performance.now() - started).toBeLessThan(2_000)
    expect(reflectMetadataFiles).toEqual(['app/real.ts'])
  }, 30_000)

  it('skips the folders that never hold the application\'s source', () => {
    const root = makeProject({
      'app/node_modules/pkg/index.ts': decorated,
      'app/dist/a.ts': decorated,
      'src/.stone/a.ts': decorated,
      'app/ok.ts': decorated
    })

    expect(readProject(root).decoratedFiles).toEqual(['app/ok.ts'])
  })

  it('reads a file whose last line is a comment with no newline, and passes over what is not source', () => {
    const root = makeProject({
      'app/a.ts': '@Controller("/x")\nclass C {}\n// the end',
      'app/data.json': '{}',
      'app/styles.css': 'a { color: red }'
    })

    expect(readProject(root).decoratedFiles).toEqual(['app/a.ts'])
  })

  it('never reads more than a fixed number of files, however large the project is', () => {
    const files = Object.fromEntries(Array.from({ length: 5_005 }, (_, index) => [`app/f${String(index)}.ts`, '@Get("/")\nclass C {}\n']))

    expect(readProject(makeProject(files)).decoratedFiles).toHaveLength(5_000)
  }, 30_000)

  it('has nothing to report when the project has no source folder, or the folder is a file', () => {
    expect(readProject(makeProject({})).decoratedFiles).toEqual([])
    expect(readProject(makeProject({ app: 'not a folder' })).decoratedFiles).toEqual([])
  })

  it('does not read a file that is too large to be source', () => {
    const root = makeProject({ 'app/big.ts': `${decorated}${'// padding\n'.repeat(120_000)}` })

    expect(readProject(root).decoratedFiles).toEqual([])
  })

  it('does not fail on a link that points nowhere', () => {
    const root = makeProject({ 'app/ok.ts': decorated })
    mkdirSync(join(root, 'app/linked'))
    symlinkSync(join(root, 'does-not-exist.ts'), join(root, 'app/linked/dead.ts'))

    expect(readProject(root).decoratedFiles).toEqual(['app/ok.ts'])
  })
})

describe('readProject: test configs', () => {
  it('lists the Vitest and Vite configs at the root, and whether each deals with decorators', () => {
    const root = makeProject({
      'vitest.config.ts': "import { decoratorSemantics } from '@stone-js/testing/vitest'\nexport default { esbuild: decoratorSemantics }\n",
      'vite.config.mjs': 'export default {}\n',
      'rollup.config.mjs': 'export default {}\n'
    })

    expect(readProject(root).testConfigs).toEqual([
      { path: 'vite.config.mjs', handlesDecorators: false },
      { path: 'vitest.config.ts', handlesDecorators: true }
    ])
  })

  it('does not fail on a config it cannot read', () => {
    const root = makeProject({})
    mkdirSync(join(root, 'vitest.config.ts'))

    expect(readProject(root).testConfigs).toEqual([{ path: 'vitest.config.ts', handlesDecorators: false }])
  })

  it('recognises the two other ways to set the transformer\'s decorator semantics', () => {
    const root = makeProject({
      'vitest.config.ts': 'export default { esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: false } } } }\n'
    })

    expect(readProject(root).testConfigs).toEqual([{ path: 'vitest.config.ts', handlesDecorators: true }])
  })

  it('reads the project root it is given', () => {
    const root = makeProject({ 'package.json': {} })
    writeFileSync(join(root, 'vitest.config.js'), 'export default {}\n')

    expect(readProject(root).root).toBe(root)
  })
})

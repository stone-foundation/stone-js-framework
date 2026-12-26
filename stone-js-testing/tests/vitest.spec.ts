import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { SERVICE_KEY, getMetadata } from '@stone-js/core'
import { decoratorSemantics, decoratorsPlugin } from '../src/vitest'

describe('the decorator semantics a runner has to be told', () => {
  it('turns the flag off, and defines class fields', () => {
    // The two options that decide which decorator form esbuild emits, and nothing else: everything
    // else keeps coming from the project's own tsconfig, so JSX, target and paths behave as usual.
    expect(decoratorSemantics).toEqual({
      tsconfigRaw: { compilerOptions: { experimentalDecorators: false, useDefineForClassFields: true } }
    })
  })

  it('is the same value `stone test` generates, so a project gets one answer', () => {
    // The CLI writes these two options into the config it generates. Published here for a project
    // that keeps its own runner config, and asserted so the two cannot drift into two answers.
    const generated = { experimentalDecorators: false, useDefineForClassFields: true }

    expect(decoratorSemantics.tsconfigRaw.compilerOptions).toEqual(generated)
  })
})

/**
 * A decorated class, written the way a project writes it: the framework's own `@Service`, on a
 * class that also carries a decorated method and an initialised field. Nothing is stubbed: the output of
 * the plugin is written to a real file and imported, so the framework's decorator runs on what the
 * plugin produced.
 */
const SOURCE = `
import { Service } from '@stone-js/core'

function loud (value: Function, context: ClassMethodDecoratorContext): Function {
  return function (this: unknown, ...args: unknown[]): string { return String(value.apply(this, args)).toUpperCase() }
}

@Service({ alias: 'greeter' })
export class Greeter {
  readonly greeting: string = 'hello'

  @loud
  greet (name: string): string { return \`\${this.greeting} \${name}\` }
}
`

const FILE = '/project/app/services/Greeter.ts'

/** What the plugin answers for a module, called the way a bundler calls a transform hook. */
const run = async (code: string, id: string): Promise<{ code: string, map: string } | null> => {
  return await decoratorsPlugin().transform(code, id)
}

describe('decoratorsPlugin()', () => {
  let directory: string

  beforeAll(() => {
    // Inside the package, not in the system temp directory: the file has to resolve
    // `@stone-js/core` the way a project's own module does.
    directory = mkdtempSync(join(__dirname, '.generated-'))
  })

  afterAll(() => rmSync(directory, { recursive: true, force: true }))

  it('runs first, so the bundler never sees a decorator in a form it cannot lower', () => {
    expect(decoratorsPlugin()).toEqual(expect.objectContaining({ name: 'stone:decorators', enforce: 'pre' }))
  })

  it('emits the form the framework runs on, whatever the tsconfig says about experimentalDecorators', async () => {
    // The project says `experimentalDecorators: true` for the checker. The plugin does not read it:
    // the framework runs on 2023-11 and the form is stated here, which is what makes a bundler that
    // ignores the esbuild option (Vite 8, on Oxc) irrelevant.
    const output = await run(SOURCE, FILE)

    expect(output).not.toBeNull()
    expect(output?.code).not.toMatch(/__decorate\b/)
    expect(output?.code).not.toMatch(/^@Service/m)

    const file = join(directory, 'Greeter.mjs')
    writeFileSync(file, output?.code ?? '')
    const { Greeter } = await import(/* @vite-ignore */ pathToFileURL(file).href)

    // The framework's own decorator accepted it, and registered the service from the class's metadata.
    expect(getMetadata(Greeter, SERVICE_KEY)).toEqual({ alias: 'greeter', isClass: true })

    // The method decorator replaced the method, and the typed field was defined.
    expect(new Greeter().greet('Ada')).toBe('HELLO ADA')
  })

  it('hands back a source map, so a stack trace still points at the file the developer wrote', async () => {
    const output = await run(SOURCE, FILE)

    expect(JSON.parse(output?.map ?? '{}')).toEqual(expect.objectContaining({ version: 3, sources: [expect.any(String)] }))
  })

  it('keeps JSX for the bundler, which knows how the project wants it compiled', async () => {
    const output = await run(`
      import { Page } from '@stone-js/use-react'

      @Page('/')
      export class Home { render () { return <h1>Hello</h1> } }
    `, '/project/app/pages/Home.tsx')

    expect(output?.code).toContain('<h1>Hello</h1>')
    expect(output?.code).not.toMatch(/^\s*@Page/m)
  })

  it.each([
    ['a file that is not TypeScript', '/project/app/Greeter.js'],
    ['a style sheet', '/project/app/main.css'],
    ['a dependency', '/project/node_modules/some-package/Greeter.ts'],
    ['a virtual module', '\0virtual:Greeter.ts']
  ])('leaves %s alone', async (_name, id) => {
    expect(await run(SOURCE, id)).toBeNull()
  })

  it('leaves a file without a decorator to the bundler', async () => {
    expect(await run('export const answer: number = 42', FILE)).toBeNull()
  })

  it('reads the file name before the query a runner appends to it', async () => {
    const output = await run(SOURCE, `${FILE}?t=1700000000000`)

    expect(output?.code).not.toMatch(/^@Service/m)
  })

  it('cuts the query at its first question mark, however many follow', async () => {
    const output = await run(SOURCE, `${FILE}?${'?'.repeat(100000)}`)

    expect(output?.code).not.toMatch(/^@Service/m)
    expect(await run(SOURCE, '?'.repeat(100000))).toBeNull()
  })

  it('reads the extension of a module in any of the TypeScript spellings', async () => {
    for (const id of ['/project/app/Greeter.mts', '/project/app/Greeter.cts']) {
      expect((await run(SOURCE, id))?.code).not.toMatch(/^@Service/m)
    }
  })
})

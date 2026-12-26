import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { IBlueprint, IncomingEvent } from '@stone-js/core'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { inferRenderingStrategy, isCSR, isDeclarative, isLazyViews, isSSR } from '../src/utils'

/**
 * How a project decides how it builds when nothing is configured: it looks at its own files.
 *
 * The question each time is what the files *declare* (a class decorated with `@StoneApp`, an import
 * of the router and a call to `@Routing()` or `routerBlueprint`, an import of an adapter), never
 * which words they contain. A documentation page that shows those declarations as text carries every
 * one of those words and declares none of them.
 */

const blueprint = (data: Record<string, unknown> = {}): IBlueprint => ({
  get: (key: string, fallback: unknown) => data[key] ?? fallback,
  is: (key: string, expected: unknown) => data[key] === expected
}) as unknown as IBlueprint

// No flag, no override: the detection has to read the files.
const event = (): IncomingEvent => ({
  is: (_key: string, expected: unknown) => expected === undefined,
  get: (_key: string, fallback: unknown) => fallback
}) as unknown as IncomingEvent

let project: string

/**
 * Writes a project's `app/` folder and returns the blueprint that points the scan at it.
 */
function app (files: Record<string, string>): IBlueprint {
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(project, 'app', ...name.split('/').slice(0, -1)), { recursive: true })
    writeFileSync(join(project, 'app', name), source)
  }

  return blueprint({ 'stone.builder.input.all': join(project, 'app/**/*.{ts,tsx,js,jsx,mjsx}') })
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'stone-detect-'))
})

afterEach(() => {
  rmSync(project, { recursive: true, force: true })
})

/**
 * The ways a documentation page carries a sample: each one wraps the sample so that the file still
 * parses, and in none of them is the sample code. Samples have no braces, angle brackets, backticks
 * or `${`, so every wrapper can hold every sample.
 */
const jsxAttribute = (value: string): string => `"${value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`

const carriers: Array<[string, (sample: string) => string]> = [
  ['JSX text', (sample) => `export const Page = () => <pre>${sample}</pre>\n`],
  ['a JSX attribute', (sample) => `export const Page = () => <Code sample=${jsxAttribute(sample)} />\n`],
  ['a string', (sample) => `export const sample = ${JSON.stringify(sample)}\n`],
  ['a template literal', (sample) => `export const sample = \`${sample}\`\n`],
  ['a block comment', (sample) => `/*\n${sample}\n*/\nexport const nothing = 1\n`],
  ['a line comment', (sample) => `${sample.split('\n').map((line) => `// ${line}`).join('\n')}\nexport const nothing = 1\n`]
]

describe('isDeclarative', () => {
  const sample = 'import \'@stone-js/core\'\n@StoneApp()\nexport class Application'
  const imperative = 'import { defineStoneApp } from \'@stone-js/core\'\nexport const Application = defineStoneApp({})\n'

  it('finds the class that declares the application', () => {
    const files = { 'Application.ts': 'import { StoneApp } from \'@stone-js/core\'\n\n@StoneApp({ name: \'x\' })\nexport class Application {}\n' }

    expect(isDeclarative(app(files), event())).toBe(true)
  })

  it.each([
    ['stacked with other decorators', 'import { StoneApp } from \'@stone-js/core\'\nimport { Routing } from \'@stone-js/router\'\n\n@Routing()\n@StoneApp()\nexport class A {}\n'],
    ['on a default export', 'import { StoneApp } from \'@stone-js/core\'\n@StoneApp()\nexport default class A {}\n'],
    ['on the same line as the class', 'import { StoneApp } from \'@stone-js/core\'\n@StoneApp() export class A {}\n'],
    ['without parentheses', 'import { StoneApp } from \'@stone-js/core\'\n@StoneApp\nexport class A {}\n'],
    ['with a space after the arobase', 'import { StoneApp } from \'@stone-js/core\'\n@ StoneApp()\nexport class A {}\n'],
    ['on a class expression', 'import { StoneApp } from \'@stone-js/core\'\nexport const A = @StoneApp() class {}\n']
  ])('finds the declaration %s', (_name, source) => {
    expect(isDeclarative(app({ 'Application.ts': source }), event())).toBe(true)
  })

  it('does not treat an imperative application as declarative', () => {
    expect(isDeclarative(app({ 'Application.ts': imperative }), event())).toBe(false)
  })

  it.each(carriers)('is not fooled by a documentation page that shows the declaration as %s', (_name, carry) => {
    const files = { 'Application.ts': imperative, 'pages/Decorators.tsx': carry(sample) }

    expect(isDeclarative(app(files), event())).toBe(false)
  })

  it('still finds the declaration when a page next to it only shows one', () => {
    const files = {
      'Application.ts': 'import { StoneApp } from \'@stone-js/core\'\n@StoneApp()\nexport class Application {}\n',
      'pages/Decorators.tsx': carriers[0][1](sample)
    }

    expect(isDeclarative(app(files), event())).toBe(true)
  })

  it('needs the import as well as the decorator, as it always did', () => {
    expect(isDeclarative(app({ 'Application.ts': '@StoneApp()\nexport class Application {}\n' }), event())).toBe(false)
  })

  it('does not take a decorator on a member for the application declaration', () => {
    const source = 'import \'@stone-js/core\'\nexport class Other {\n  @StoneApp()\n  run () {}\n}\n'

    expect(isDeclarative(app({ 'Other.ts': source }), event())).toBe(false)
  })

  it('reads a `.ts` file as TypeScript, where an angle-bracket assertion is not JSX', () => {
    const source = 'import { StoneApp } from \'@stone-js/core\'\nconst anything = <any>globalThis\n@StoneApp()\nexport class A { x = anything }\n'

    expect(isDeclarative(app({ 'Application.ts': source }), event())).toBe(true)
  })

  it('falls back to the text for a file that does not parse, as it always did', () => {
    const files = { 'Broken.tsx': 'import \'@stone-js/core\'\nconst App = @StoneApp\n' }

    expect(isDeclarative(app(files), event())).toBe(true)
  })

  it('falls back to nothing for a file that does not parse and only talks about the application', () => {
    expect(isDeclarative(app({ 'Broken.tsx': 'import \'@stone-js/core\'\nconst = = StoneApp\n' }), event())).toBe(false)
  })

  it('answers false for a project without any source file', () => {
    expect(isDeclarative(app({}), event())).toBe(false)
  })
})

describe('isLazyViews', () => {
  const decorated = 'import \'@stone-js/router\'\n@Routing()\nexport class Application'
  const blueprinted = 'import \'@stone-js/router\'\nexport const modules = [routerBlueprint]'

  it.each([
    ['the Routing decorator on the application class', 'import { Routing } from \'@stone-js/router\'\n\n@Routing()\nexport class Application {}\n'],
    ['the Routing decorator stacked with others', 'import { Routing } from \'@stone-js/router\'\nimport { StoneApp } from \'@stone-js/core\'\n\n@Routing()\n@StoneApp()\nexport class Application {}\n'],
    ['the router blueprint in an imperative application', 'import { routerBlueprint } from \'@stone-js/router\'\nexport const Application = define({}, [routerBlueprint])\n'],
    ['the router blueprint under another name', 'import { routerBlueprint as router } from \'@stone-js/router\'\nexport const Application = define({}, [router])\n'],
    ['the router blueprint from a namespace import', 'import * as router from \'@stone-js/router\'\nexport const Application = define({}, [router.routerBlueprint])\n'],
    ['the router imported dynamically', 'export const load = async () => (await import(\'@stone-js/router\')).routerBlueprint\n'],
    ['the router re-exported with its blueprint', 'export { routerBlueprint } from \'@stone-js/router\'\n']
  ])('is on for %s', (_name, source) => {
    expect(isLazyViews(app({ 'Application.ts': source }), event())).toBe(true)
  })

  it('is off for an application that does not use the router', () => {
    expect(isLazyViews(app({ 'Application.ts': 'export const Application = 1\n' }), event())).toBe(false)
  })

  it('is off when the router is imported but neither the decorator nor the blueprint is used', () => {
    expect(isLazyViews(app({ 'Page.ts': 'import { Get } from \'@stone-js/router\'\nexport const route = Get\n' }), event())).toBe(false)
  })

  it.each(carriers)('is not fooled by a documentation page that shows a Routing decorator as %s', (_name, carry) => {
    const files = { 'Application.ts': 'export const Application = 1\n', 'pages/Routing.tsx': carry(decorated) }

    expect(isLazyViews(app(files), event())).toBe(false)
  })

  it.each(carriers)('is not fooled by a documentation page that shows the router blueprint as %s', (_name, carry) => {
    const files = { 'Application.ts': 'export const Application = 1\n', 'pages/Routing.tsx': carry(blueprinted) }

    expect(isLazyViews(app(files), event())).toBe(false)
  })

  it('is not fooled by a name that appears in a string next to a real router import', () => {
    const source = 'import { Get } from \'@stone-js/router\'\nexport const help = \'pass routerBlueprint or @Routing\'\nexport const route = Get\n'

    expect(isLazyViews(app({ 'Page.ts': source }), event())).toBe(false)
  })

  it('still turns on when the real declaration sits next to a page that only shows one', () => {
    const files = {
      'Application.ts': 'import { Routing } from \'@stone-js/router\'\n@Routing()\nexport class Application {}\n',
      'pages/Routing.tsx': carriers[0][1](decorated)
    }

    expect(isLazyViews(app(files), event())).toBe(true)
  })

  it('needs the router import as well as the decorator, as it always did', () => {
    expect(isLazyViews(app({ 'Application.ts': '@Routing()\nexport class Application {}\n' }), event())).toBe(false)
  })

  it('does not take a decorator on a member for the router declaration', () => {
    const source = 'import \'@stone-js/router\'\nexport class Other {\n  @Routing()\n  run () {}\n}\n'

    expect(isLazyViews(app({ 'Other.ts': source }), event())).toBe(false)
  })

  it('falls back to the text for a file that does not parse, as it always did', () => {
    const files = { 'Broken.tsx': 'import \'@stone-js/router\'\nconst r = @Routing\n' }

    expect(isLazyViews(app(files), event())).toBe(true)
  })

  it('falls back to the text for the blueprint too, and to nothing when the words are not there', () => {
    expect(isLazyViews(app({ 'Broken.tsx': 'import \'@stone-js/router\'\nconst = = routerBlueprint\n' }), event())).toBe(true)
    expect(isLazyViews(app({ 'Broken.tsx': 'import \'@stone-js/router\'\nconst = = RoutingOptions\n' }), event())).toBe(false)
  })
})

describe('rendering strategy', () => {
  const browser = 'import { Browser } from \'@stone-js/browser-adapter\'\n'
  const node = 'import { NodeHttp } from \'@stone-js/node-http-adapter\'\n'

  describe('inferRenderingStrategy', () => {
    it.each([
      ['a browser adapter alone is client-side rendering', browser, 'csr'],
      ['a browser adapter next to a server adapter is server-side rendering', browser + node, 'ssr'],
      ['a server adapter alone says nothing', node, undefined],
      ['no adapter says nothing', 'export const a = 1\n', undefined],
      ['an export from the adapter counts as an import', 'export { Browser } from \'@stone-js/browser-adapter\'\n', 'csr'],
      ['a dynamic import counts as an import', 'export const load = () => import(\'@stone-js/browser-adapter\')\n', 'csr'],
      ['a dynamic import of a server adapter counts', browser + 'export const load = () => import(\'@stone-js/node-http-adapter\')\n', 'ssr'],
      ['a require call counts as an import', browser + 'const a = require(\'@stone-js/node-http-adapter\')\n', 'ssr'],
      ['an import-equals declaration counts as an import', 'import adapter = require(\'@stone-js/browser-adapter\')\n', 'csr'],
      ['an import type counts as an import', browser + 'export type A = typeof import(\'@stone-js/aws-lambda-adapter\')\n', 'ssr'],
      ['a template literal import path counts', 'export const load = () => import(`@stone-js/browser-adapter`)\n', 'csr'],
      ['a third-party adapter counts as another adapter', browser + 'import \'some-custom-adapter\'\n', 'ssr'],
      ['a subpath of an adapter is not an adapter name', browser + 'import \'@stone-js/node-http-adapter/extra\'\n', 'csr']
    ])('%s', (_name, source, expected) => {
      expect(inferRenderingStrategy(source, 'Application.ts')).toBe(expected)
    })

    it.each(carriers)('does not read an adapter shown as %s', (_name, carry) => {
      const sample = 'import \'@stone-js/browser-adapter\'\nimport \'@stone-js/node-http-adapter\''

      expect(inferRenderingStrategy(carry(sample), 'Page.tsx')).toBeUndefined()
    })

    it('does not let a sample add a server adapter to a real browser import', () => {
      const source = browser + 'export const Page = () => <pre>import \'@stone-js/node-http-adapter\'</pre>\n'

      expect(inferRenderingStrategy(source, 'Page.tsx')).toBe('csr')
    })

    it('does not let a sample add a browser adapter to a real server import', () => {
      const source = node + 'export const sample = "import \'@stone-js/browser-adapter\'"\n'

      expect(inferRenderingStrategy(source, 'Page.tsx')).toBeUndefined()
    })

    it('reads the file by the extension it was given', () => {
      const source = browser + 'const anything = <any>globalThis\nimport \'@stone-js/node-http-adapter\'\nexport { anything }\n'

      expect(inferRenderingStrategy(source, 'Application.ts')).toBe('ssr')
    })

    it('reads a source given without a file name as TSX', () => {
      expect(inferRenderingStrategy(browser)).toBe('csr')
    })

    it('falls back to the text for a file that does not parse, as it always did', () => {
      expect(inferRenderingStrategy('import \'@stone-js/browser-adapter\'\nconst = = =\n', 'Broken.ts')).toBe('csr')
      expect(inferRenderingStrategy('import \'@stone-js/browser-adapter\'\nconst = = = \'@stone-js/node-http-adapter\'\n', 'Broken.ts')).toBe('ssr')
    })
  })

  describe('in a project', () => {
    const application = {
      'Application.ts': 'import { Browser } from \'@stone-js/browser-adapter\'\nimport { NodeHttp } from \'@stone-js/node-http-adapter\'\nexport const a = [Browser, NodeHttp]\n'
    }

    it('detects a server-rendered application', () => {
      const config = app(application)

      expect(isSSR(config, event())).toBe(true)
      expect(isCSR(config, event())).toBe(false)
    })

    it('detects a client-rendered application', () => {
      const config = app({ 'Application.ts': browser + 'export const a = Browser\n' })

      expect(isCSR(config, event())).toBe(true)
      expect(isSSR(config, event())).toBe(false)
    })

    it('keeps a server-rendered application server-rendered when a page shows a browser-only sample', () => {
      // The damaging direction: client-side rendering is tested first, so one page quoting a single
      // import was enough to make the whole project build as a single page application.
      const config = app({
        ...application,
        'pages/Adapters.tsx': 'export const Page = () => <pre>import \'@stone-js/browser-adapter\'</pre>\n'
      })

      expect(isCSR(config, event())).toBe(false)
      expect(isSSR(config, event())).toBe(true)
    })

    it('keeps a client-rendered application client-rendered when a page shows both adapters', () => {
      const config = app({
        'Application.ts': browser + 'export const a = Browser\n',
        'pages/Adapters.tsx': 'export const sample = `import \'@stone-js/browser-adapter\'\nimport \'@stone-js/node-http-adapter\'`\n'
      })

      expect(isCSR(config, event())).toBe(true)
      expect(isSSR(config, event())).toBe(false)
    })

    it('infers nothing from pages that only talk about adapters', () => {
      const config = app({
        'pages/Adapters.tsx': 'export const Page = () => <pre>import \'@stone-js/browser-adapter\'</pre>\n',
        'pages/Servers.tsx': 'export const sample = "import \'@stone-js/node-http-adapter\'"\n'
      })

      expect(isCSR(config, event())).toBe(false)
      expect(isSSR(config, event())).toBe(false)
    })
  })
})

describe('reading a project again', () => {
  const declaring = 'import { StoneApp } from \'@stone-js/core\'\n@StoneApp()\nexport class Application {}\n'
  const imperative = 'import { defineStoneApp } from \'@stone-js/core\'\nexport const Application = defineStoneApp({})\n'

  it('answers for the file as it is now, not as it was the last time it was read', () => {
    const config = app({ 'Application.ts': declaring })

    expect(isDeclarative(config, event())).toBe(true)

    writeFileSync(join(project, 'app/Application.ts'), imperative)
    expect(isDeclarative(config, event())).toBe(false)

    writeFileSync(join(project, 'app/Application.ts'), declaring)
    expect(isDeclarative(config, event())).toBe(true)
  })

  it('answers the same every time it is asked of a file that has not changed', () => {
    const config = app({ 'Application.ts': declaring, 'pages/Docs.tsx': 'export const Docs = () => <pre>import \'@stone-js/core\' @StoneApp()</pre>\n' })

    expect([1, 2, 3].map(() => isDeclarative(config, event()))).toEqual([true, true, true])
  })

  it('keeps answering right for more files than it remembers', () => {
    const adapter = 'import \'@stone-js/browser-adapter\'\n'

    for (let index = 0; index < 520; index++) {
      expect(inferRenderingStrategy(`${adapter}export const n = ${index}\n`, `generated-${index}.ts`)).toBe('csr')
    }

    // The earliest ones were forgotten: they are read again, and read right.
    expect(inferRenderingStrategy(`${adapter}import 'some-adapter'\n`, 'generated-0.ts')).toBe('ssr')
    expect(inferRenderingStrategy(`${adapter}export const n = 519\n`, 'generated-519.ts')).toBe('csr')
  })
})

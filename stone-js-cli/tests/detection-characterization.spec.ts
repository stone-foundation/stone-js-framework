import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { IBlueprint, IncomingEvent } from '@stone-js/core'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { inferRenderingStrategy, isCSR, isDeclarative, isLazyViews, isSSR } from '../src/utils'

/**
 * What the build detection said about real application files, captured from the implementation that
 * read the raw text (`content.includes(...)`), before it learned to read declarations.
 *
 * The fixtures are the entry files of this repository's own starters, lab applications and
 * monorepo apps, copied as they were (only their long dashes were replaced). Reading a file's
 * declarations instead of its text must not change a single verdict for any of them: none of them
 * merely mentions what it declares, so the old and the new reading have to agree. A verdict that
 * moves here is a regression, not an improvement.
 *
 * `lazy` is the router detection, `declarative` the `@StoneApp` detection, `strategy` what the file
 * says about rendering.
 */
const FIXTURES = join(__dirname, 'fixtures/detection')

const characterised: Array<{ fixture: string, as: string, lazy: boolean, declarative: boolean, strategy: 'csr' | 'ssr' | undefined }> = [
  { fixture: 'react-declarative-standard.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: true, strategy: 'ssr' },
  { fixture: 'react-imperative-standard.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: false, strategy: 'ssr' },
  { fixture: 'react-declarative-basic.Application.tsx.txt', as: 'Application.tsx', lazy: false, declarative: true, strategy: 'csr' },
  { fixture: 'react-imperative-basic.Application.tsx.txt', as: 'Application.tsx', lazy: false, declarative: false, strategy: 'csr' },
  { fixture: 'react-imperative-full.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: false, strategy: 'ssr' },
  { fixture: 'react-declarative-standard.WelcomePage.tsx.txt', as: 'WelcomePage.tsx', lazy: false, declarative: false, strategy: undefined },
  { fixture: 'service-declarative-standard.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: true, strategy: undefined },
  { fixture: 'service-imperative-standard.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: false, strategy: undefined },
  { fixture: 'monorepo-web.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: true, strategy: 'csr' },
  { fixture: 'showcase.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: true, strategy: 'ssr' },
  { fixture: 'lab-spa.Application.ts.txt', as: 'Application.ts', lazy: true, declarative: true, strategy: 'ssr' },
  { fixture: 'vanilla-declarative.Application.js.txt', as: 'Application.js', lazy: true, declarative: true, strategy: undefined },
  { fixture: 'vanilla-imperative.Application.js.txt', as: 'Application.js', lazy: true, declarative: false, strategy: undefined }
]

const blueprint = (data: Record<string, unknown>): IBlueprint => ({
  get: (key: string, fallback: unknown) => data[key] ?? fallback,
  is: (key: string, expected: unknown) => data[key] === expected
}) as unknown as IBlueprint

// No override: the detection has to read the files.
const event = (): IncomingEvent => ({
  is: (_key: string, expected: unknown) => expected === undefined,
  get: (_key: string, fallback: unknown) => fallback
}) as unknown as IncomingEvent

describe('build detection, real application files', () => {
  let project: string

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'stone-detect-characterization-'))
  })

  afterEach(() => {
    rmSync(project, { recursive: true, force: true })
  })

  it.each(characterised)('keeps its verdicts for $fixture', ({ fixture, as, lazy, declarative, strategy }) => {
    const source = readFileSync(join(FIXTURES, fixture), 'utf-8')
    mkdirSync(join(project, 'app'), { recursive: true })
    writeFileSync(join(project, 'app', as), source)
    const config = blueprint({ 'stone.builder.input.all': join(project, 'app/**/*.{ts,tsx,js,jsx,mjsx}') })

    expect(isLazyViews(config, event())).toBe(lazy)
    expect(isDeclarative(config, event())).toBe(declarative)
    expect(isCSR(config, event())).toBe(strategy === 'csr')
    expect(isSSR(config, event())).toBe(strategy === 'ssr')
    expect(inferRenderingStrategy(source, as)).toBe(strategy)
  })
})

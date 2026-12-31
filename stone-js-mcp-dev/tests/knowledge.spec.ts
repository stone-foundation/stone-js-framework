import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StoneApp, Service } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { JsonHttpResponse } from '@stone-js/http-core'
import { Controller, Get, Routing } from '@stone-js/router'
import { getConcept, searchKnowledge, knowledgeBase } from '../src/knowledge'
import { generateLlmsTxt, generateLlmsFullTxt } from '../src/llms'
import { renderPitfalls } from '../src/pitfalls'

/** The packages the workspace publishes: a directory with a manifest that is not private nor a starter kit. */
function publishedPackages (): Set<string> {
  const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const names = readdirSync(workspaceRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && (entry.name === 'stone-js' || entry.name.startsWith('stone-js-')))
    // A directory is not yet a package: one being scaffolded has no manifest, and these tests ask which
    // packages *ship*, not which folders exist.
    .map((entry) => resolve(workspaceRoot, entry.name, 'package.json'))
    .filter((manifest) => existsSync(manifest))
    .map((manifest) => JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string, private?: boolean })
    .filter((manifest) => manifest.private !== true && manifest.name?.startsWith('@stone-js/') === true && !manifest.name.endsWith('starters'))
    .map((manifest) => manifest.name as string)

  return new Set(names)
}

/** Lowercase and drop separators, so "cloud-file", "Cloud file" and "cloudFile" compare equal. */
function squash (text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '')
}

describe('knowledge base', () => {
  it('has concepts, modules, pitfalls, best-practices and gaps', () => {
    expect(knowledgeBase.concepts.length).toBeGreaterThan(5)
    expect(knowledgeBase.modules.some((m) => m.package === '@stone-js/core')).toBe(true)
    expect(knowledgeBase.pitfalls.length).toBeGreaterThan(5)
    expect(knowledgeBase.bestPractices.length).toBeGreaterThan(0)
    expect(knowledgeBase.gaps.some((g) => g.name === 'ORM')).toBe(true)
  })

  it('lists every published workspace package as a module, and nothing else', () => {
    const listed = knowledgeBase.modules.map((entry) => entry.package)

    expect(new Set(listed).size, 'a package is listed twice').toBe(listed.length)
    expect([...listed].sort()).toEqual([...publishedPackages()].sort())
  })

  it('names no gap after something that ships', () => {
    const shipped = [...publishedPackages()].map((name) => squash(name.slice('@stone-js/'.length)))

    for (const gap of knowledgeBase.gaps) {
      const name = squash(gap.name)
      const clash = shipped.find((short) => short.length > 2 && name.includes(short))
      expect(clash, `the gap "${gap.name}" names "${String(clash)}", which ships`).toBeUndefined()
    }
  })

  it('says what is true of state between events', () => {
    const state = getConcept('ephemeral-context')?.summary ?? ''
    const rules = [...knowledgeBase.bestPractices.map((practice) => practice.rule), ...knowledgeBase.pitfalls.map((pitfall) => `${pitfall.never} ${pitfall.always}`)].join('\n')
    const pitfall = knowledgeBase.pitfalls.find((entry) => entry.id === 'state')

    expect(state).toContain('keeps no state between events')
    expect(state).toContain('store or driver')
    // The wrong advice, which an agent followed straight into a bug: state held by the application itself.
    expect(rules).not.toMatch(/shared scope|module-level singleton/i)
    expect(pitfall?.never).toMatch(/Keep application state in a module variable/)
    expect(pitfall?.always).toMatch(/store or driver/)
  })

  it('says what is true of decorators', () => {
    const runner = knowledgeBase.pitfalls.find((entry) => entry.id === 'test-runner')
    const metadata = knowledgeBase.pitfalls.find((entry) => entry.id === 'reflect-metadata')
    const text = [runner, metadata].map((entry) => `${entry?.never ?? ''} ${entry?.always ?? ''} ${entry?.why ?? ''}`).join('\n')

    expect(metadata?.always).toContain('2023-11')
    expect(metadata?.never).toContain('reflect-metadata')
    // The flag stays in tsconfig.json for the checker; what must change is the runner, never the flag.
    expect(runner?.never).toContain('delete `experimentalDecorators: true`')
    expect(runner?.always).toContain('experimentalDecorators: false')
    expect(text).not.toMatch(/never enable experimentalDecorators/i)
  })

  it('gives every module a summary and a tier, and no entry a dash', () => {
    for (const entry of knowledgeBase.modules) {
      expect(entry.summary.length, entry.package).toBeGreaterThan(10)
      expect(entry.tier, entry.package).toBeDefined()
    }
    expect(JSON.stringify(knowledgeBase)).not.toContain('\u2014')
  })

  it('getConcept finds a concept (case-insensitive) or returns undefined', () => {
    expect(getConcept('CONTINUUM')?.title).toBe('Continuum Architecture')
    expect(getConcept('nope')).toBeUndefined()
  })

  it('searchKnowledge matches across kinds and returns [] for an empty query', () => {
    expect(searchKnowledge('')).toEqual([])
    const results = searchKnowledge('edge')
    expect(results.length).toBeGreaterThan(0)
    expect(results.some((r) => r.kind === 'module')).toBe(true)

    const kinds = new Set(searchKnowledge('stone').map((r) => r.kind))
    expect(kinds.size).toBeGreaterThan(1)
  })

  it.each(['stone', 'edge', ' EDGE ', 'continuum', 'never', 'orm', 'why', 'a', 'zzzz-nothing'])('lists what %j matches by kind, each kind in the order it is written, with the titles and texts it shows', (query) => {
    const q = query.trim().toLowerCase()
    const has = (text: string): boolean => text.toLowerCase().includes(q)
    const expected = [
      ...knowledgeBase.concepts.filter((c) => has(c.id) || has(c.title) || has(c.summary)).map((c) => ({ kind: 'concept', title: c.title, text: c.summary })),
      ...knowledgeBase.modules.filter((m) => has(m.package) || has(m.summary)).map((m) => ({ kind: 'module', title: m.package, text: m.summary })),
      ...knowledgeBase.pitfalls.filter((p) => has(p.id) || has(p.never) || has(p.always) || has(p.why)).map((p) => ({ kind: 'pitfall', title: `Never: ${p.never}`, text: `Always: ${p.always} Why: ${p.why}` })),
      ...knowledgeBase.bestPractices.filter((b) => has(b.rule) || has(b.why)).map((b) => ({ kind: 'best-practice', title: b.rule, text: b.why })),
      ...knowledgeBase.gaps.filter((g) => has(g.name) || has(g.note)).map((g) => ({ kind: 'gap', title: g.name, text: g.note }))
    ]

    expect(searchKnowledge(query)).toEqual(expected)
  })

  it('matches concepts, pitfalls, best-practices and gaps too', () => {
    expect(searchKnowledge('continuum').some((r) => r.kind === 'concept')).toBe(true)
    expect(searchKnowledge('experimentalDecorators').some((r) => r.kind === 'pitfall')).toBe(true)
    expect(searchKnowledge('metadata').some((r) => r.kind === 'pitfall')).toBe(true)
    expect(searchKnowledge('setUserResolver').some((r) => r.kind === 'best-practice')).toBe(true)
    expect(searchKnowledge('ORM').some((r) => r.kind === 'gap')).toBe(true)
  })
})

describe('llms.txt generators', () => {
  it('generateLlmsTxt lists the title, concepts and modules', () => {
    const txt = generateLlmsTxt()
    expect(txt).toContain('# Stone.js')
    expect(txt).toContain('Continuum Architecture')
    expect(txt).toContain('@stone-js/core')
  })

  it('generateLlmsFullTxt adds the pitfalls, best-practices and gaps', () => {
    const txt = generateLlmsFullTxt()
    expect(txt).toContain('## Pitfalls (never X, always Y)')
    expect(txt).toContain(renderPitfalls().join('\n'))
    expect(txt).toContain('## Best practices')
    expect(txt).toContain('## Known gaps')
    expect(txt).toContain('experimentalDecorators')
  })
})

describe('what the knowledge base says about state', () => {
  it('is what a real application does: nothing survives from one event to the next', async () => {
    const built: string[] = []

    @Service({ singleton: true, alias: 'counter' })
    class Counter {
      readonly id = built.push('service')
    }

    @Controller('/count')
    class CountController {
      readonly counter: Counter

      constructor ({ counter }: any) {
        built.push('controller')
        this.counter = counter
      }

      @Get('/', { name: 'count' })
      @JsonHttpResponse(200)
      count (): unknown { return { service: this.counter.id } }
    }

    @Routing()
    @NodeHttp({ default: true })
    @StoneApp({ name: 'Counting' })
    class Application {}

    const app = await createTestApp({ platform: 'node_http', envFile: false, modules: [Application, Counter, CountController] as any })
    const first: any = await app.send(makeIncomingHttpEvent({ url: '/count' }))
    const second: any = await app.send(makeIncomingHttpEvent({ url: '/count' }))

    // A singleton is a singleton of one event: the second event builds its own.
    expect(first.statusCode).toBe(200)
    expect(second.statusCode).toBe(200)
    expect(built.filter((entry) => entry === 'controller')).toHaveLength(2)
    expect(built.filter((entry) => entry === 'service')).toHaveLength(2)
  })
})

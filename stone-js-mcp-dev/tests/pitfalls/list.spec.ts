import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { knowledgeBase } from '../../src/knowledge'
import { buildMcpServer } from '../../src/McpDevServer'
import { pitfalls, renderPitfalls } from '../../src/pitfalls'
import { stoneMcpTools } from '../../src/tools'

/** The root of the workspace, where every `evidence` path is relative to. */
const WORKSPACE = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** Everything one entry says, as one text. */
const textOf = (entry: (typeof pitfalls)[number]): string => [entry.id, entry.never, entry.always, entry.why].join('\n')

describe('the list of pitfalls', () => {
  it('is short, and every entry says what to avoid, what to write instead and why', () => {
    expect(pitfalls.length).toBeGreaterThanOrEqual(10)
    expect(pitfalls.length).toBeLessThanOrEqual(15)
    expect(new Set(pitfalls.map((entry) => entry.id)).size, 'two entries share an id').toBe(pitfalls.length)

    for (const entry of pitfalls) {
      expect(entry.id, 'an id is a slug').toMatch(/^[a-z]+(-[a-z]+)*$/)
      expect(entry.never.length, `${entry.id}: never`).toBeGreaterThan(20)
      expect(entry.always.length, `${entry.id}: always`).toBeGreaterThan(20)
      expect(entry.why.length, `${entry.id}: why`).toBeGreaterThan(20)
      // The rule is one line each, so a reader skims it.
      expect(entry.never, `${entry.id}: never is one line`).not.toMatch(/\n/)
      expect(entry.always, `${entry.id}: always is one line`).not.toMatch(/\n/)
      expect(entry.evidence.length, `${entry.id}: evidence`).toBeGreaterThan(0)
    }
  })

  it('points every entry at files that exist, so the list cannot rot when a file moves', () => {
    for (const entry of pitfalls) {
      for (const path of entry.evidence) {
        expect(path, `${entry.id}: evidence is relative to the workspace`).not.toMatch(/^\/|\.\./)
        expect(existsSync(resolve(WORKSPACE, path)), `${entry.id}: ${path} does not exist`).toBe(true)
      }
    }
  })

  it('names, as evidence, source or tests of the workspace and never a build output', () => {
    for (const path of pitfalls.flatMap((entry) => entry.evidence)) {
      expect(path, path).not.toMatch(/(^|\/)(dist|docs|node_modules|coverage)\//)
    }
  })

  it('has no em dash and no en dash in any entry, nor a spaced hyphen standing in for one', () => {
    for (const entry of pitfalls) {
      expect(JSON.stringify(entry), entry.id).not.toMatch(/[\u2013\u2014]/)
      expect(textOf(entry), entry.id).not.toMatch(/ - /)
    }
    expect(renderPitfalls().join('\n')).not.toMatch(/[\u2013\u2014]/)
  })

  it('names no other framework, states nothing that is only planned, and no unreleased command', () => {
    const text = pitfalls.map(textOf).join('\n')

    expect(text).not.toMatch(/\b(express|nestjs?|next\.?js|fastify|koa|laravel|django|rails|spring|hono)\b/i)
    expect(text).not.toMatch(/roadmap|planned|coming soon|will soon|in a future release|in review/i)
    expect(text).not.toMatch(/\bTypeScript\b/)
  })

  it('names only packages that exist and tools the server registers', () => {
    const modules = new Set(knowledgeBase.modules.map((entry) => entry.package))
    const tools = new Set(stoneMcpTools.map((tool) => tool.name))
    const text = pitfalls.map(textOf).join('\n')

    for (const name of text.match(/@stone-js\/[a-z-]+/g) ?? []) {
      expect(modules.has(name), `${name} is not a published package`).toBe(true)
    }
    for (const name of text.match(/\bstone_[a-z_]+/g) ?? []) {
      expect(tools.has(name), `${name} is not a tool of this server`).toBe(true)
    }
  })

  it('is the list the knowledge base serves, in the same order', () => {
    expect(knowledgeBase.pitfalls).toBe(pitfalls)
  })

  it('renders every entry as three lines that say it word for word', () => {
    const lines = renderPitfalls()

    expect(lines).toHaveLength(pitfalls.length * 3)
    pitfalls.forEach((entry, index) => {
      expect(lines.slice(index * 3, index * 3 + 3)).toEqual([`- **Never:** ${entry.never}`, `  **Always:** ${entry.always}`, `  Why: ${entry.why}`])
    })
    expect(renderPitfalls([pitfalls[0]])).toHaveLength(3)
  })

  it('is pointed to by the core skill, which does not repeat it', () => {
    const skill = readFileSync(resolve(WORKSPACE, 'stone-js-mcp-dev/skills/stone-js/SKILL.md'), 'utf-8')

    expect(skill).toContain('stone_best_practices')
    expect(skill).toMatch(/Pitfalls/)
    // A rule copied into the skill is a second source that drifts from the list.
    for (const entry of pitfalls) {
      expect(skill, `the skill repeats ${entry.id}`).not.toContain(entry.never)
      expect(skill, `the skill repeats ${entry.id}`).not.toContain(entry.always)
    }
  })

  it('is taught by no skill the package ships in a way the list forbids', () => {
    const dir = resolve(WORKSPACE, 'stone-js-mcp-dev/skills')
    const skills = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => readFileSync(resolve(dir, entry.name, 'SKILL.md'), 'utf-8'))

    expect(skills.length).toBeGreaterThan(0)
    for (const skill of skills) {
      // `get(key)` is a field lookup, so the request is never `event.get('body')` nor `event.get('params')`.
      expect(skill).not.toMatch(/event\.get(<[^>]*>)?\(\s*['"](body|params|headers|query)['"]/)
      expect(skill).not.toMatch(/import\s+['"]reflect-metadata['"]/)
    }
  })
})

describe('the list over the MCP protocol', () => {
  it('is what a connected assistant gets from stone_best_practices, entries and text', async () => {
    const server = buildMcpServer({ quiet: true }, () => {})
    const client = new Client({ name: 'test', version: '0' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    const listed = (await client.listTools()).tools.find((tool) => tool.name === 'stone_best_practices')
    const result: any = await client.callTool({ name: 'stone_best_practices', arguments: {} })
    const payload = JSON.parse(result.content.map((part: any) => part.text).join(''))

    expect(listed?.description).toMatch(/never X, always Y/)
    expect(payload.pitfalls).toEqual(pitfalls)
    expect(payload.text).toBe(renderPitfalls().join('\n'))
    await client.close()
  })

  it('is announced in the instructions the server hands the assistant when it connects', async () => {
    const server = buildMcpServer({ quiet: true }, () => {})
    const client = new Client({ name: 'test', version: '0' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    expect(client.getInstructions()).toContain('stone_best_practices')
    await client.close()
  })
})

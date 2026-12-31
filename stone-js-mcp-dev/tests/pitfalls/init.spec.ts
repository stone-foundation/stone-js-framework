import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { IncomingEvent } from '@stone-js/core'
import { pitfalls, renderPitfalls } from '../../src/pitfalls'
import { initForAssistants } from '../../src/assistants/install'
import { McpCommand } from '../../src/commands/McpCommand'
import { cleanup, makeProject, realTools } from '../assistants/support'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

/** The managed block of a context file, markers included. */
const blockOf = (text: string): string => /<!-- stone-js:begin[\s\S]*?<!-- stone-js:end -->/.exec(text)?.[0] ?? ''

/** How many times a text occurs in another. */
const count = (text: string, part: string): number => text.split(part).length - 1

/** The context file of each assistant that writes one. */
const CONTEXT_FILES = { claude: 'CLAUDE.md', cursor: '.cursor/rules/stone-js.mdc', copilot: '.github/copilot-instructions.md', gemini: 'GEMINI.md', agents: 'AGENTS.md' } as const

describe('stone mcp --init writes the pitfalls into the context file', () => {
  it.each(Object.entries(CONTEXT_FILES))('for %s: every entry, word for word, inside the managed block', (assistant, file) => {
    const root = makeProject()

    initForAssistants({ root, targets: [assistant as keyof typeof CONTEXT_FILES], tools: realTools() })

    const text = readFileSync(join(root, file), 'utf-8')
    const block = blockOf(text)
    expect(block).toContain('### Pitfalls: never X, always Y')
    expect(block).toContain(renderPitfalls().join('\n'))
    for (const entry of pitfalls) {
      expect(block, entry.id).toContain(`- **Never:** ${entry.never}`)
      expect(block, entry.id).toContain(`  **Always:** ${entry.always}`)
      expect(block, entry.id).toContain(`  Why: ${entry.why}`)
    }
    // Never outside the markers: the text before and after the block is the developer's.
    expect(text.replace(block, '')).not.toContain('**Never:**')
  })

  it('from the command a developer types, `stone mcp --init --claude`', async () => {
    const root = makeProject()
    vi.spyOn(process, 'cwd').mockReturnValue(root)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const store: Record<string, unknown> = {}
    const blueprint = { get: (key: string, fallback?: unknown) => (key in store ? store[key] : fallback) }
    const command = new McpCommand({ make: () => blueprint } as never)
    const event = IncomingEvent.create({ source: { platform: 'node_console', rawEvent: {}, rawContext: {} }, metadata: { init: true, claude: true, _extra: [], _script: 'stone', _task: 'mcp' } })

    await command.handle(event)

    const block = blockOf(readFileSync(join(root, 'CLAUDE.md'), 'utf-8'))
    expect(block).toContain(renderPitfalls().join('\n'))
    expect(count(block, '**Never:**')).toBe(pitfalls.length)
  })

  it('keeps what the developer wrote above and below, and adds the block to a file that already exists', () => {
    const above = '# My project\n\nAlways answer in French.\n\n'
    const below = '\n## Notes\n\nNever commit .env.\n'
    const root = makeProject({ 'CLAUDE.md': above.trimEnd() + '\n' })
    initForAssistants({ root, targets: ['claude'], tools: realTools() })
    const first = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    writeFileSync(join(root, 'CLAUDE.md'), `${above}${blockOf(first)}\n${below}`)

    initForAssistants({ root, targets: ['claude'], tools: realTools() })

    const text = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(text.startsWith(above)).toBe(true)
    expect(text.endsWith(below)).toBe(true)
    expect(count(text, '**Never:**')).toBe(pitfalls.length)
  })

  it('does not duplicate the block when it runs again, and says nothing changed', () => {
    const root = makeProject()
    initForAssistants({ root, targets: ['claude'], tools: realTools() })
    const once = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')

    const second = initForAssistants({ root, targets: ['claude'], tools: realTools() })
    initForAssistants({ root, targets: ['claude'], tools: realTools() })

    const text = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(text).toBe(once)
    expect(count(text, '### Pitfalls: never X, always Y')).toBe(1)
    expect(count(text, '**Never:**')).toBe(pitfalls.length)
    expect(second.entries.find((entry) => entry.kind === 'context')?.outcome).toBe('unchanged')
  })

  it('refreshes an older block in place after an upgrade, instead of adding a second one', () => {
    const root = makeProject()
    initForAssistants({ root, targets: ['claude'], tools: realTools(), version: '0.8.20' })
    const stale = readFileSync(join(root, 'CLAUDE.md'), 'utf-8').replace(renderPitfalls().join('\n'), '- **Never** an entry an older release wrote.\n  **Always** is gone.\n  Why: it was replaced.')
    writeFileSync(join(root, 'CLAUDE.md'), `# Mine\n\n${stale}`)

    const result = initForAssistants({ root, targets: ['claude'], tools: realTools(), version: '0.9.0' })

    const text = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(result.entries.find((entry) => entry.kind === 'context')?.outcome).toBe('updated')
    expect(text.startsWith('# Mine\n\n')).toBe(true)
    expect(text).not.toContain('an entry an older release wrote')
    expect(count(text, '**Never:**')).toBe(pitfalls.length)
    expect(count(text, 'version 0.9.0')).toBe(1)
  })

  it('writes the same list for every assistant that shares a file, and nothing outside the block', () => {
    const root = makeProject()

    initForAssistants({ root, targets: ['codex', 'antigravity', 'agents'], tools: realTools() })

    const text = readFileSync(join(root, 'AGENTS.md'), 'utf-8')
    expect(count(text, '**Never:**')).toBe(pitfalls.length)
    expect(text.replace(blockOf(text), '').trim()).toBe('')
  })

  it('writes no dash and no name of another framework into the file', () => {
    const root = makeProject()

    initForAssistants({ root, targets: ['claude'], tools: realTools() })

    const block = blockOf(readFileSync(join(root, 'CLAUDE.md'), 'utf-8'))
    expect(block).not.toMatch(/[\u2013\u2014]/)
    expect(block).not.toMatch(/\b(express|nestjs?|next\.?js|fastify|koa|laravel|django|rails|spring)\b/i)
  })
})

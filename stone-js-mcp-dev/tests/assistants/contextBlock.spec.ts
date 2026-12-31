import { join } from 'node:path'
import { knowledgeBase } from '../../src/knowledge'
import { pitfalls, renderPitfalls } from '../../src/pitfalls'
import { readProjectFacts } from '../../src/assistants/projectFacts'
import { TARGETS } from '../../src/assistants/targets'
import { initForAssistants } from '../../src/assistants/install'
import { isApplicationRule, plain, renderContextBlock } from '../../src/assistants/contextBlock'
import { cleanup, makeProject, PACKAGE_SKILLS, realTools, shippedSkills, writeFiles } from './support'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

afterEach(cleanup)

/** The block an assistant would be given for a project, as text. */
function blockFor (root: string, overrides: Partial<Parameters<typeof renderContextBlock>[0]> = {}): string {
  const skills = shippedSkills().map((name) => ({ name, description: `Use when working on ${name}. Then more text.` }))
  return renderContextBlock({ facts: readProjectFacts(root), skillsDir: '.claude/skills', skills, tools: realTools(), version: '0.8.20', ...overrides }).join('\n')
}

describe('the context file states facts of this project', () => {
  it('names the app and says whether it is TypeScript or JavaScript from the tsconfig', () => {
    const javascript = makeProject()
    const typescript = makeProject({ 'tsconfig.json': '{ "compilerOptions": {} }' })

    expect(blockFor(javascript)).toContain('- App: `tasks-api`, written in JavaScript (ESM).')
    expect(blockFor(typescript)).toContain('- App: `tasks-api`, written in TypeScript (ESM).')
  })

  it('falls back to the folder name without a package.json, and says so plainly without one that is readable', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), '{ not json')

    const block = blockFor(root)

    expect(block).toContain(`- App: \`${root.split('/').pop() as string}\`, written in JavaScript.`)
    expect(block).toContain('- Stone.js modules: none found in `package.json`.')
    expect(block).not.toContain('(ESM)')
  })

  it('lists the @stone-js modules, preferring the installed version to the declared range', () => {
    const root = makeProject()
    mkdirSync(join(root, 'node_modules/@stone-js/core'), { recursive: true })
    writeFileSync(join(root, 'node_modules/@stone-js/core/package.json'), JSON.stringify({ name: '@stone-js/core', version: '0.8.19' }))

    const block = blockFor(root)

    expect(block).toContain('- Adapters: `@stone-js/node-http-adapter` ^0.8.20 (declared, not installed).')
    expect(block).toContain('`@stone-js/core` 0.8.19, `@stone-js/router` ^0.8.20 (declared, not installed)')
    expect(block).toMatch(/- Tooling: `@stone-js\/cli`/)
  })

  it('warns when no adapter is installed, since an application needs one', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'bare', dependencies: { '@stone-js/core': '^0.8.20' } }))

    expect(blockFor(root)).toContain('- Adapters: none installed. An application needs at least one to run.')
  })

  it('reports a package outside the knowledge base as a module, and the config file it finds', () => {
    const root = makeProject({ 'stone.config.js': 'export default {}' })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', dependencies: { '@stone-js/not-published-yet': '1.0.0' } }))

    const block = blockFor(root)

    expect(block).toContain('- Modules: `@stone-js/not-published-yet` 1.0.0 (declared, not installed).')
    expect(block).toContain('- Build configuration: `stone.config.mjs`.')
  })

  it('says there is no build configuration when there is no stone config', () => {
    const bare = makeProject()
    rmSync(join(bare, 'stone.config.mjs'))

    expect(readProjectFacts(bare).stoneConfig).toBeUndefined()
    expect(blockFor(bare)).toContain('- Build configuration: none, the defaults apply.')
  })

  it('lists the scripts that call the stone CLI, and only those', () => {
    const block = blockFor(makeProject())

    expect(block).toContain('- Scripts: `npm run dev` (stone dev), `npm run build` (stone build), `npm run test` (stone test).')
    expect(block).not.toContain('eslint')
  })

  it('leaves out the scripts line when no script calls the CLI', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', scripts: { lint: 'eslint .' } }))

    expect(blockFor(root)).not.toContain('- Scripts:')
  })

  it('tells how to run the tests: stone test, with the reason', () => {
    const block = blockFor(makeProject())

    expect(block).toContain('`npx stone test`')
    expect(block).toContain('not with bare `vitest`')
    expect(block).toContain('`decoratorSemantics` from `@stone-js/testing/vitest`')
  })
})

describe('the context file points at the skills the package ships', () => {
  it('lists each skill with where it lives and when to open it', () => {
    const block = blockFor(makeProject(), { skillsDir: '.cursor/skills', skills: [{ name: 'stone-js-testing', description: 'Explains testing. Load when writing or fixing a test, or when a test passes but the server answers 500.' }, { name: 'stone-js', description: 'Use when writing a Stone.js app. Pair with the tools.' }, { name: 'stone-js-bare' }] })

    expect(block).toContain('The skills are in `.cursor/skills/`.')
    expect(block).toContain('- `stone-js-testing`: load when writing or fixing a test, or when a test passes but the server answers 500.')
    expect(block).toContain('- `stone-js`: Use when writing a Stone.js app.')
    expect(block).toContain('- `stone-js-bare`: see its SKILL.md.')
  })

  it('shortens a very long description at a word', () => {
    const long = `Use when ${'working on a very long description of everything '.repeat(10)}.`

    const line = blockFor(makeProject(), { skills: [{ name: 'long', description: long }] }).split('\n').find((candidate) => candidate.startsWith('- `long`')) as string

    expect(line.length).toBeLessThan(260)
    expect(line.endsWith('...')).toBe(true)
  })

  it('has no skills section when there is nothing installed', () => {
    expect(blockFor(makeProject(), { skills: [] })).not.toContain('### Skills')
  })

  /** The line the context file writes for a skill with this description. */
  const lineFor = (description: string | undefined): string =>
    blockFor(makeProject(), { skills: [{ name: 'x', description }] }).split('\n').find((candidate) => candidate.startsWith('- `x`')) as string

  it.each([
    ['takes what the description says to load it for', 'Explains things. Load when writing a test. More text.', '- `x`: load when writing a test.'],
    ['takes it at the end of the text too', 'Explains things. Load when writing a test.', '- `x`: load when writing a test.'],
    ['falls back to the first sentence when it never says when to load', 'Use when writing an app. Pair with the tools.', '- `x`: Use when writing an app.'],
    ['keeps a sentence that has no final period as it is, and ends it', 'Load when writing a test', '- `x`: Load when writing a test.'],
    ['joins a description written over several lines', 'Explains\n  things.\n  Load when\n  writing   a\ttest.\nMore.', '- `x`: load when writing a test.'],
    ['takes a dash for a comma', 'Use when a thing \u2014 or another \u2013 happens. More.', '- `x`: Use when a thing, or another, happens.'],
    ['says where to look when there is no description', undefined, '- `x`: see its SKILL.md.'],
    ['cuts a long text at the last whole word, and says it was cut', `Use when ${'word '.repeat(60)}`, `- \`x\`: Use when ${'word '.repeat(41).trimEnd()}...`],
    ['cuts a long text that is cut just after a space', `Use when ${'abcdefg '.repeat(30)}`, `- \`x\`: Use when ${'abcdefg '.repeat(25)}abcdefg...`],
    ['cuts a long text with no space in it where it stands', 'a'.repeat(300), `- \`x\`: ${'a'.repeat(217)}...`]
  ])('writes a skill that %s', (_label, description, expected) => {
    expect(lineFor(description)).toBe(expected)
  })

  it.each([
    ['spaces', `${' '.repeat(50_000)}x`],
    ['dashes between spaces', 'a \u2014 '.repeat(50_000)],
    ['spaces, tabs and new lines', `${'\t \n'.repeat(50_000)}x`],
    ['a dash after a wall of spaces', `${' '.repeat(50_000)}\u2014`]
  ])('reads a description made of %s in linear time', (_label, hostile) => {
    const started = performance.now()
    const text = plain(hostile)
    const line = lineFor(`Load when ${hostile}`)

    expect(performance.now() - started).toBeLessThan(2_000)
    expect(text).not.toMatch(/\s{2}|[\u2013\u2014]/)
    expect(line.length).toBeLessThan(260)
  })
})

describe('the context file draws on the sources that cannot drift', () => {
  it('names only tools the server registers, and every tool it registers', () => {
    const block = blockFor(makeProject())
    const registry = realTools().map((tool) => tool.name)

    const named = [...new Set(block.match(/`(stone_[a-z_]+)`/g)?.map((token) => token.slice(1, -1)))]

    expect(named.sort()).toEqual([...registry].sort())
  })

  it('states the conventions of the knowledge base that concern an application, and none about building the framework', () => {
    const block = blockFor(makeProject())
    const forApplications = knowledgeBase.bestPractices.filter((practice) => isApplicationRule(practice.rule))

    expect(forApplications.length).toBeGreaterThanOrEqual(2)
    for (const practice of forApplications) { expect(block).toContain(plain(practice.rule)) }
    for (const practice of knowledgeBase.bestPractices.filter((entry) => !isApplicationRule(entry.rule))) { expect(block).not.toContain(plain(practice.rule)) }
    expect(knowledgeBase.bestPractices.length - forApplications.length).toBeGreaterThan(0)
    expect(block).not.toMatch(/monorepo|framework module|workspace:\*/)
  })

  it('carries the pitfalls the package knows, every entry word for word, in one block', () => {
    const block = blockFor(makeProject())

    expect(block.split('\n').filter((line) => line.startsWith('### Pitfalls'))).toEqual(['### Pitfalls: never X, always Y'])
    expect(block).toContain(renderPitfalls(knowledgeBase.pitfalls).join('\n'))
    for (const entry of pitfalls) {
      expect(block, entry.id).toContain(`- **Never:** ${entry.never}`)
      expect(block, entry.id).toContain(`  **Always:** ${entry.always}`)
      expect(block, entry.id).toContain(`  Why: ${entry.why}`)
    }
    // The paths that prove a rule are for the tool, and name files of the framework's own repository, which this project does not have.
    expect(block).not.toContain('stone-js-core/src')
    expect(block).toContain('The `stone_best_practices` tool returns the same list')
  })

  it('puts the pitfalls where the first read finds them: after the project, before the commands', () => {
    const headings = blockFor(makeProject()).split('\n').filter((line) => line.startsWith('### '))

    expect(headings.slice(0, 3)).toEqual(['### This project', '### Pitfalls: never X, always Y', '### Commands'])
  })

  it('carries the traps that shipped as defects, in the words that tell what to write instead', () => {
    const block = blockFor(makeProject())

    // The request accessors, never the field lookup mistaken for the request.
    expect(block).toContain('`getBody()`')
    expect(block).toContain('`getUser()`')
    expect(block).toContain('`getParam(\'id\')`')
    expect(block).toContain('`event.get(\'body\')`')
    // Routes live on a controller.
    expect(block).toContain('`@Controller()` or `@EventHandler()`')
    // Services are registered with an alias and destructured.
    expect(block).toContain('`@Service({ alias: \'tasks\' })`')
    // Real-kernel tests.
    expect(block).toContain('`createTestApp()`')
    // No state between events.
    expect(block).toContain('Keep application state in a module variable')
    // An adapter is mandatory.
    expect(block).toContain('Leave the application without an adapter')
    // Decorators: no reflect-metadata, and the tsconfig flag the starters set.
    expect(block).toContain('Import `reflect-metadata`')
    expect(block).toContain('delete `experimentalDecorators: true`')
    expect(block).not.toMatch(/never (enable|use) `?experimentalDecorators/i)
    // The two paradigms stay a convention.
    expect(block).toContain('`define*` twin')
  })

  it('keeps every rule a developer can act on, each followed by its reason', () => {
    const lines = blockFor(makeProject()).split('\n')
    const reasons = lines.filter((line) => line.startsWith('  Why: '))

    expect(reasons.length).toBe(pitfalls.length + knowledgeBase.bestPractices.filter((practice) => isApplicationRule(practice.rule)).length)
  })
})

describe('what the context file never says', () => {
  const text = (): string => blockFor(makeProject({ 'tsconfig.json': '{}' }))

  it('contains no em-dash or en-dash, even when a description it quotes has one', () => {
    const dashed = blockFor(makeProject(), { skills: [{ name: 'dashy', description: 'Use when a thing \u2014 or another \u2013 happens. More.' }], tools: [{ name: 'own_tool', description: 'Does a thing \u2014 and more.' }] })

    expect(text()).not.toMatch(/[\u2013\u2014]/)
    expect(dashed).not.toMatch(/[\u2013\u2014]/)
    expect(dashed).toContain('Use when a thing, or another, happens.')
  })

  it('names no other framework and states nothing that is only planned', () => {
    expect(text()).not.toMatch(/\b(express|nestjs?|next\.?js|fastify|koa|laravel|django|rails|spring)\b/i)
    expect(text()).not.toMatch(/roadmap|planned|coming soon|will soon|in a future release/i)
  })

  it('is concise: between 80 and 150 lines for the skills the package ships today, the pitfalls included', () => {
    const lines = text().split('\n').length

    expect(lines).toBeGreaterThanOrEqual(80)
    expect(lines).toBeLessThanOrEqual(150)
  })

  it('is the same text every time it is made, so running again changes nothing', () => {
    expect(text()).toBe(text())
  })

  it('keeps a table row on one line when a description holds a pipe', () => {
    const block = blockFor(makeProject(), { tools: [{ name: 'weird', description: 'Pick a | b' }] })

    expect(block).toContain('| `weird` | Pick a / b |')
  })
})

describe('the assistants that share a file agree on what it says', () => {
  it('shares a context file only between assistants whose skills live in the same folder', () => {
    const byFile = new Map<string, Set<string>>()
    for (const target of Object.values(TARGETS)) { byFile.set(target.context.path, (byFile.get(target.context.path) ?? new Set()).add(target.skillsDir)) }

    for (const [file, folders] of byFile) { expect(folders.size, file).toBe(1) }
  })

  it('writes one AGENTS.md for Codex, Antigravity and the neutral target', () => {
    const root = makeProject()

    initForAssistants({ root, targets: ['codex', 'antigravity', 'agents'], tools: realTools() })

    expect(readFileSync(join(root, 'AGENTS.md'), 'utf-8')).toContain('The skills are in `.agents/skills/`.')
  })

  it('lists the skills of the package in the block it writes, found at run time', () => {
    const root = makeProject()
    const source = makeProject()
    writeFiles(source, {
      'extra-skill/SKILL.md': '---\nname: extra-skill\ndescription: Use when the package gains a skill. Load when it does.\n---\nBody\n'
    })

    initForAssistants({ root, targets: ['claude'], tools: realTools(), skillsDir: source })

    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).toContain('- `extra-skill`: load when it does.')
    expect(shippedSkills(PACKAGE_SKILLS).length).toBeGreaterThan(0)
  })
})

describe('plain writes text that came from outside as one line without dashes', () => {
  it.each([
    ['collapses every kind of whitespace to one space', 'a \t\n  b\u00a0\u00a0c', 'a b c'],
    ['trims both ends', '  \n a  b \t', 'a b'],
    ['turns a dash and the spaces around it into a comma', 'a \u2014 b', 'a, b'],
    ['does the same for the shorter dash', 'a \u2013 b', 'a, b'],
    ['turns a dash with no space around it into a comma and a space', 'a\u2014b', 'a, b'],
    ['turns a dash after a space only', 'a \u2014b', 'a, b'],
    ['turns a dash before a space only', 'a\u2014 b', 'a, b'],
    ['turns every dash of a run', 'a \u2014 \u2013 b', 'a, , b'],
    ['turns a dash at the start of the text', '\u2014 b', ', b'],
    ['turns a dash at the end of the text', 'b \u2014', 'b,'],
    ['sees a dash between non-breaking spaces', 'a\u00a0\u2014\u00a0b', 'a, b'],
    ['leaves a hyphen alone', 'a - b \u002d\u002d c', 'a - b -- c'],
    ['leaves an empty text empty', '', '']
  ])('%s', (_label, text, expected) => {
    expect(plain(text)).toBe(expected)
  })
})

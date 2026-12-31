import { join } from 'node:path'
import { initForAssistants } from '../../src/assistants/install'
import { cleanup, makeProject, makeTemp, PACKAGE_SKILLS, PACKAGE_VERSION, realTools, shippedSkills, tree, writeFiles } from './support'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * What each assistant's own documentation says a project holds. Written out here on purpose, apart
 * from the table the command uses, so a wrong path in the command fails a test instead of agreeing with itself.
 */
const EXPECTED = {
  claude: { mcp: '.mcp.json', skills: '.claude/skills', context: 'CLAUDE.md' },
  cursor: { mcp: '.cursor/mcp.json', skills: '.cursor/skills', context: '.cursor/rules/stone-js.mdc' },
  codex: { mcp: '.codex/config.toml', skills: '.agents/skills', context: 'AGENTS.md' },
  copilot: { mcp: '.mcp.json', skills: '.github/skills', context: '.github/copilot-instructions.md' },
  gemini: { mcp: '.gemini/settings.json', skills: '.gemini/skills', context: 'GEMINI.md' },
  antigravity: { mcp: '.agents/mcp_config.json', skills: '.agents/skills', context: 'AGENTS.md' },
  agents: { mcp: '.mcp.json', skills: '.agents/skills', context: 'AGENTS.md' }
} as const

type Assistant = keyof typeof EXPECTED
const ASSISTANTS = Object.keys(EXPECTED) as Assistant[]

const tools = realTools()
const run = (root: string, targets: Assistant[], extra: { dryRun?: boolean, force?: boolean, version?: string, skillsDir?: string } = {}): ReturnType<typeof initForAssistants> =>
  initForAssistants({ root, targets, tools, ...extra })

/** The Stone.js block of a context file, markers included. */
const blockOf = (text: string): string => /<!-- stone-js:begin[\s\S]*?<!-- stone-js:end -->|# stone-js:begin[\s\S]*?# stone-js:end/.exec(text)?.[0] ?? ''

afterEach(cleanup)

describe.each(ASSISTANTS)('stone mcp --init --%s on a real project', (assistant) => {
  const expected = EXPECTED[assistant]

  it('registers the MCP server in the assistant\'s own project file', () => {
    const root = makeProject()

    run(root, [assistant])

    const text = readFileSync(join(root, expected.mcp), 'utf-8')
    if (expected.mcp.endsWith('.toml')) {
      expect(text).toContain('[mcp_servers.stone]')
      expect(text).toContain('command = "npx"')
      expect(text).toContain('args = ["stone", "mcp"]')
    } else {
      const server = JSON.parse(text).mcpServers.stone
      expect(server).toMatchObject({ command: 'npx', args: ['stone', 'mcp'] })
      // Cursor's documentation asks for the transport to be named.
      expect(server.type).toBe(assistant === 'cursor' ? 'stdio' : undefined)
    }
  })

  it('keeps what the developer already had in that file', () => {
    const root = makeProject()
    const own = expected.mcp.endsWith('.toml')
      ? 'model = "gpt-5"\n\n[mcp_servers.mine]\ncommand = "node"\nargs = ["mine.js"]\n'
      : JSON.stringify({ theme: 'dark', mcpServers: { mine: { command: 'node', args: ['mine.js'] } } }, null, 2) + '\n'
    mkdirSync(join(root, expected.mcp, '..'), { recursive: true })
    writeFileSync(join(root, expected.mcp), own)

    run(root, [assistant])

    const text = readFileSync(join(root, expected.mcp), 'utf-8')
    if (expected.mcp.endsWith('.toml')) {
      expect(text.startsWith(own)).toBe(true)
      expect(text).toContain('[mcp_servers.stone]')
    } else {
      const config = JSON.parse(text)
      expect(config.theme).toBe('dark')
      expect(config.mcpServers.mine).toEqual({ command: 'node', args: ['mine.js'] })
      expect(config.mcpServers.stone.command).toBe('npx')
    }
  })

  it('copies every skill the installed package ships, byte for byte, with an install stamp', () => {
    const root = makeProject()
    const names = shippedSkills()
    expect(names.length).toBeGreaterThan(0)

    run(root, [assistant])

    for (const name of names) {
      const source = join(PACKAGE_SKILLS, name)
      const target = join(root, expected.skills, name)
      const files = Object.keys(tree(source))
      expect(files).toContain('SKILL.md')
      for (const file of files) {
        expect(readFileSync(join(target, file), 'utf-8'), `${name}/${file}`).toBe(readFileSync(join(source, file), 'utf-8'))
      }
      const stamp = JSON.parse(readFileSync(join(target, '.stone-js-install.json'), 'utf-8'))
      expect(stamp.installedBy).toBe('@stone-js/mcp-dev')
      expect(stamp.version).toBe(PACKAGE_VERSION)
      expect(Object.keys(stamp.files).sort()).toEqual(files.sort())
    }
  })

  it('creates the context file with the managed block between markers, and nothing else', () => {
    const root = makeProject()

    run(root, [assistant])

    const text = readFileSync(join(root, expected.context), 'utf-8')
    const block = blockOf(text)
    expect(block.split('\n')[0]).toMatch(new RegExp(`stone-js:begin \\(managed by stone mcp --init, version ${PACKAGE_VERSION.replaceAll('.', '\\.')}\\)`))
    expect(block).toContain('tasks-api')
    expect(block).toContain(`\`${expected.skills}/\``)
    // The file is the block, plus the front matter Cursor requires for a rule that always applies.
    const rest = text.replace(block, '').trim()
    expect(rest).toBe(assistant === 'cursor' ? '---\ndescription: Stone.js conventions, tools and skills for this project\nalwaysApply: true\n---' : '')
  })

  it('changes nothing when run again: the files are byte-identical and the report says unchanged', () => {
    const root = makeProject()
    run(root, [assistant])
    const first = tree(root)

    const second = run(root, [assistant])

    expect(tree(root)).toEqual(first)
    expect(second.refused).toBe(false)
    expect(second.entries.length).toBeGreaterThan(0)
    expect(second.entries.every((entry) => entry.outcome === 'unchanged')).toBe(true)
    expect(second.text).toContain('unchanged')
    expect(second.text).not.toMatch(/\b(created|updated)\b/)
  })

  it('writes nothing with --dry-run, and says what it would do', () => {
    const root = makeProject()
    const before = tree(root)

    const result = run(root, [assistant], { dryRun: true })

    expect(tree(root)).toEqual(before)
    expect(existsSync(join(root, expected.context))).toBe(false)
    expect(result.text).toContain('would create')
    expect(result.text).toContain(expected.context)
    expect(result.entries.some((entry) => entry.outcome === 'created')).toBe(true)
  })
})

describe('the report', () => {
  it('names created, updated, unchanged and skipped, and a summary line', () => {
    const root = makeProject()
    mkdirSync(join(root, '.claude/skills/stone-js'), { recursive: true })
    writeFileSync(join(root, '.claude/skills/stone-js/SKILL.md'), 'mine')

    const first = run(root, ['claude'])

    expect(first.text).toMatch(/created\s+CLAUDE\.md/)
    expect(first.text).toMatch(/skipped\s+\.claude\/skills\/stone-js\b/)
    expect(first.text).toMatch(/\d+ created, 1 skipped/)
    expect(first.text).not.toContain('\u2014')
  })

  it('never prints anything it read from the environment', () => {
    const root = makeProject()
    process.env.STONE_TEST_SECRET = 'hunter2-should-never-appear'

    const result = run(root, ASSISTANTS)

    delete process.env.STONE_TEST_SECRET
    expect(result.text).not.toContain('hunter2')
    expect(JSON.stringify(tree(root))).not.toContain('hunter2')
  })
})

describe('the managed block in a context file the developer already owns', () => {
  const own = '# Our rules\n\nBe kind to the build.\n'

  it('appends the block after a blank line to a file without markers, touching nothing else', () => {
    const root = makeProject({ 'CLAUDE.md': own })

    run(root, ['claude'])

    const text = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(text.startsWith(`${own}\n<!-- stone-js:begin`)).toBe(true)
    expect(text.endsWith('<!-- stone-js:end -->\n')).toBe(true)
    expect(text.replace(blockOf(text), '')).toBe(`${own}\n\n`)
  })

  it('adds the missing blank line when the file does not end with a newline', () => {
    const root = makeProject({ 'CLAUDE.md': '# Ours' })

    run(root, ['claude'])

    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8').startsWith('# Ours\n\n<!-- stone-js:begin')).toBe(true)
  })

  it('updates only the block when the markers exist, and keeps the text above and below', () => {
    const root = makeProject()
    run(root, ['claude'])
    const generated = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    const above = '# Above\n\nKeep me.\n\n'
    const below = '\n## Below\n\nKeep me too.\n'
    const stale = generated.replace(/version [\d.]+\)/, 'version 0.0.1)').replace('tasks-api', 'an-old-name')
    writeFileSync(join(root, 'CLAUDE.md'), `${above}${stale.trimEnd()}\n${below}`)

    const result = run(root, ['claude'])

    const text = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(text).toBe(`${above}${generated.trimEnd()}\n${below}`)
    expect(result.text).toMatch(/updated\s+CLAUDE\.md/)
  })

  it('keeps CRLF line endings, in the file and in the block it adds or rewrites', () => {
    const root = makeProject({ 'CLAUDE.md': '# Ours\r\n\r\nWindows text.\r\n' })

    run(root, ['claude'])

    const appended = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(appended.replaceAll('\r\n', '')).not.toContain('\n')
    expect(appended.startsWith('# Ours\r\n\r\nWindows text.\r\n\r\n<!-- stone-js:begin')).toBe(true)

    writeFileSync(join(root, 'CLAUDE.md'), appended.replace(/version [\d.]+\)/, 'version 0.0.1)'))
    run(root, ['claude'])
    const rewritten = readFileSync(join(root, 'CLAUDE.md'), 'utf-8')
    expect(rewritten).toBe(appended)
    expect(rewritten.replaceAll('\r\n', '')).not.toContain('\n')
  })

  it.each([
    ['a begin marker with no end marker', '# Ours\n\n<!-- stone-js:begin (managed by stone mcp --init, version 0.8.1) -->\nhalf a block\n'],
    ['an end marker with no begin marker', '# Ours\n\n<!-- stone-js:end -->\n'],
    ['an end marker before the begin marker', '<!-- stone-js:end -->\n<!-- stone-js:begin (managed by stone mcp --init, version 0.8.1) -->\n'],
    ['two begin markers', '<!-- stone-js:begin (managed by stone mcp --init, version 0.8.1) -->\n<!-- stone-js:begin (managed by stone mcp --init, version 0.8.1) -->\n<!-- stone-js:end -->\n']
  ])('refuses a damaged file (%s) without guessing and without writing anything', (_label, damaged) => {
    const root = makeProject({ 'CLAUDE.md': damaged })
    const before = tree(root)

    const result = run(root, ['claude', 'cursor'])

    expect(result.refused).toBe(true)
    expect(tree(root)).toEqual(before)
    expect(result.text).toMatch(/refused\s+CLAUDE\.md/)
    expect(result.text).toContain('stone-js:begin')
    expect(result.text).toContain('nothing was written')
  })
})

describe('skills the developer may already have', () => {
  const stamp = (root: string, skill: string): { installedBy: string, version: string, files: Record<string, string> } =>
    JSON.parse(readFileSync(join(root, '.claude/skills', skill, '.stone-js-install.json'), 'utf-8'))

  it('skips a folder that does not carry our stamp, with a message, and leaves it as it is', () => {
    const root = makeProject()
    const own = '---\nname: stone-js\ndescription: mine\n---\nMy own skill.\n'
    writeFiles(root, { '.claude/skills/stone-js/SKILL.md': own, '.claude/skills/stone-js/notes.md': 'notes' })

    const result = run(root, ['claude'])

    expect(readFileSync(join(root, '.claude/skills/stone-js/SKILL.md'), 'utf-8')).toBe(own)
    expect(existsSync(join(root, '.claude/skills/stone-js/.stone-js-install.json'))).toBe(false)
    expect(result.entries.find((entry) => entry.path === '.claude/skills/stone-js')).toMatchObject({ outcome: 'skipped' })
    expect(result.text).toContain('--force')
    expect(result.refused).toBe(false)
    // The other skills are installed all the same.
    expect(existsSync(join(root, '.claude/skills/stone-js-routing/SKILL.md'))).toBe(true)
  })

  it('--force replaces only the files we ship in that folder and leaves the others', () => {
    const root = makeProject()
    writeFiles(root, { '.claude/skills/stone-js/SKILL.md': 'mine', '.claude/skills/stone-js/notes.md': 'notes' })

    const result = run(root, ['claude'], { force: true })

    expect(readFileSync(join(root, '.claude/skills/stone-js/SKILL.md'), 'utf-8')).toBe(readFileSync(join(PACKAGE_SKILLS, 'stone-js/SKILL.md'), 'utf-8'))
    expect(readFileSync(join(root, '.claude/skills/stone-js/notes.md'), 'utf-8')).toBe('notes')
    expect(stamp(root, 'stone-js').installedBy).toBe('@stone-js/mcp-dev')
    expect(result.entries.find((entry) => entry.path === '.claude/skills/stone-js')).toMatchObject({ outcome: 'updated' })
  })

  it('--force does not touch a server entry the developer customised, since that file is not ours', () => {
    const root = makeProject({ '.mcp.json': JSON.stringify({ mcpServers: { stone: { command: 'my-stone', args: [] } } }) })

    run(root, ['claude'], { force: true })

    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf-8')).mcpServers.stone).toEqual({ command: 'my-stone', args: [] })
  })

  it('never deletes a file of the developer, whatever the options', () => {
    const root = makeProject({
      'CLAUDE.md': '# Mine\n',
      '.claude/skills/mine/SKILL.md': 'mine',
      '.claude/skills/stone-js/extra.md': 'extra',
      '.claude/settings.json': '{}'
    })
    const before = tree(root)

    run(root, ['claude'], { force: true })
    run(root, ['claude'], { force: true })

    const after = tree(root)
    for (const path of Object.keys(before)) { expect(after[path], path).toBeDefined() }
    expect(after['.claude/skills/mine/SKILL.md']).toBe('mine')
    expect(after['.claude/skills/stone-js/extra.md']).toBe('extra')
    expect(after['.claude/settings.json']).toBe('{}')
  })

  describe('an upgrade, with a skill source of two versions', () => {
    const source = (_root: string, _version: string, files: Record<string, string>): string => {
      const dir = makeTemp('stone-skills-')
      writeFiles(dir, Object.fromEntries(Object.entries(files).map(([path, content]) => [join('demo', path), content])))
      return dir
    }
    const SKILL = (text: string): string => `---\nname: demo\ndescription: A demo skill. Load when demoing.\n---\n${text}\n`

    it('updates a folder that carries our stamp, and records the new version', () => {
      const root = makeProject()
      run(root, ['claude'], { version: '0.8.1', skillsDir: source(root, '1', { 'SKILL.md': SKILL('one'), 'references/a.md': 'a1' }) })

      const result = run(root, ['claude'], { version: '0.8.2', skillsDir: source(root, '2', { 'SKILL.md': SKILL('two'), 'references/a.md': 'a2' }) })

      expect(readFileSync(join(root, '.claude/skills/demo/SKILL.md'), 'utf-8')).toContain('two')
      expect(readFileSync(join(root, '.claude/skills/demo/references/a.md'), 'utf-8')).toBe('a2')
      expect(stamp(root, 'demo').version).toBe('0.8.2')
      expect(result.entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'updated' })
      expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).toContain('version 0.8.2)')
    })

    it('records a new version even when the files did not change, so a later run knows what is installed', () => {
      const root = makeProject()
      const dir = source(root, '1', { 'SKILL.md': SKILL('one') })
      run(root, ['claude'], { version: '0.8.1', skillsDir: dir })

      run(root, ['claude'], { version: '0.8.2', skillsDir: dir })

      expect(stamp(root, 'demo').version).toBe('0.8.2')
    })

    it('removes a file we installed that the new version no longer ships, but only when nobody edited it', () => {
      const root = makeProject()
      run(root, ['claude'], { version: '0.8.1', skillsDir: source(root, '1', { 'SKILL.md': SKILL('one'), 'references/old.md': 'old', 'references/edited.md': 'orig' }) })
      writeFileSync(join(root, '.claude/skills/demo/references/edited.md'), 'edited by the developer')

      const result = run(root, ['claude'], { version: '0.8.2', skillsDir: source(root, '2', { 'SKILL.md': SKILL('two') }) })

      expect(existsSync(join(root, '.claude/skills/demo/references/old.md'))).toBe(false)
      expect(readFileSync(join(root, '.claude/skills/demo/references/edited.md'), 'utf-8')).toBe('edited by the developer')
      expect(result.text).toContain('edited.md')
    })

    it('keeps a file the developer edited in a skill we own, unless --force', () => {
      const root = makeProject()
      run(root, ['claude'], { version: '0.8.1', skillsDir: source(root, '1', { 'SKILL.md': SKILL('one') }) })
      writeFileSync(join(root, '.claude/skills/demo/SKILL.md'), SKILL('my own tuning'))
      const two = source(root, '2', { 'SKILL.md': SKILL('two') })

      const kept = run(root, ['claude'], { version: '0.8.2', skillsDir: two })
      expect(readFileSync(join(root, '.claude/skills/demo/SKILL.md'), 'utf-8')).toContain('my own tuning')
      expect(kept.text).toContain('edited')
      expect(kept.text).toContain('--force')

      run(root, ['claude'], { version: '0.8.2', skillsDir: two, force: true })
      expect(readFileSync(join(root, '.claude/skills/demo/SKILL.md'), 'utf-8')).toContain('two')
    })

    it('remembers an edited file as edited, so the next run does not take it for ours', () => {
      const root = makeProject()
      run(root, ['claude'], { version: '0.8.1', skillsDir: source(root, '1', { 'SKILL.md': SKILL('one') }) })
      writeFileSync(join(root, '.claude/skills/demo/SKILL.md'), SKILL('my own tuning'))
      const two = source(root, '2', { 'SKILL.md': SKILL('two') })

      run(root, ['claude'], { version: '0.8.2', skillsDir: two })
      run(root, ['claude'], { version: '0.8.2', skillsDir: two })

      expect(readFileSync(join(root, '.claude/skills/demo/SKILL.md'), 'utf-8')).toContain('my own tuning')
    })

    it('treats a stamp that is not ours, or not readable, as no stamp', () => {
      const root = makeProject()
      const dir = source(root, '1', { 'SKILL.md': SKILL('one') })
      writeFiles(root, { '.claude/skills/demo/SKILL.md': 'mine', '.claude/skills/demo/.stone-js-install.json': JSON.stringify({ installedBy: 'someone-else', files: {} }) })

      const result = run(root, ['claude'], { skillsDir: dir })

      expect(result.entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'skipped' })

      writeFiles(root, { '.claude/skills/demo/.stone-js-install.json': '{ not json' })
      expect(run(root, ['claude'], { skillsDir: dir }).entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'skipped' })
    })

    it('skips a skill whose destination is a file, and a folder that is not a skill', () => {
      const root = makeProject({ '.claude/skills/demo': 'a file in the way' })
      const dir = source(root, '1', { 'SKILL.md': SKILL('one') })
      writeFiles(dir, { 'not-a-skill/readme.md': 'no SKILL.md here', 'Bad Name/SKILL.md': '---\nname: Bad Name\ndescription: x\n---\n', 'wrong/SKILL.md': '---\nname: other\ndescription: x\n---\n' })

      const result = run(root, ['claude'], { skillsDir: dir })

      expect(readFileSync(join(root, '.claude/skills/demo'), 'utf-8')).toBe('a file in the way')
      expect(result.text).toMatch(/skipped\s+\.claude\/skills\/demo/)
      expect(result.text).toMatch(/skipped\s+skills\/Bad Name/)
      expect(result.text).toMatch(/skipped\s+skills\/wrong/)
      expect(existsSync(join(root, '.claude/skills/not-a-skill'))).toBe(false)
      expect(result.refused).toBe(false)
    })
  })
})

describe('what it will not write', () => {
  it('refuses to write outside the project when a folder is a symlink that leaves it', () => {
    const outside = makeProject()
    const root = makeProject()
    symlinkSync(outside, join(root, '.claude'))
    const before = tree(outside)

    const result = run(root, ['claude'])

    expect(result.refused).toBe(true)
    expect(result.text).toContain('outside the project')
    expect(tree(outside)).toEqual(before)
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false)
  })

  it('refuses to write through a context file that is a symlink to a file outside the project', () => {
    const outside = makeProject({ 'elsewhere.md': 'not ours' })
    const root = makeProject()
    symlinkSync(join(outside, 'elsewhere.md'), join(root, 'CLAUDE.md'))

    const result = run(root, ['claude'])

    expect(result.refused).toBe(true)
    expect(readFileSync(join(outside, 'elsewhere.md'), 'utf-8')).toBe('not ours')
  })

  it('writes through a symlink that stays inside the project, once, as a CLAUDE.md pointing at AGENTS.md does', () => {
    const root = makeProject({ 'AGENTS.md': '# Shared\n' })
    symlinkSync('AGENTS.md', join(root, 'CLAUDE.md'))

    const result = run(root, ['claude', 'agents'])

    expect(result.refused).toBe(false)
    expect(lstatSync(join(root, 'CLAUDE.md')).isSymbolicLink()).toBe(true)
    const shared = readFileSync(join(root, 'AGENTS.md'), 'utf-8')
    expect(shared.startsWith('# Shared\n\n<!-- stone-js:begin')).toBe(true)
    expect(shared.match(/stone-js:begin/g)).toHaveLength(1)
    expect(result.entries.find((entry) => entry.path === 'AGENTS.md')).toMatchObject({ outcome: 'skipped' })

    const first = tree(root)
    const again = run(root, ['claude', 'agents'])
    expect(tree(root)).toEqual(first)
    expect(again.entries.every((entry) => entry.outcome === 'unchanged' || entry.outcome === 'skipped')).toBe(true)
  })

  it('does not follow a symlink inside a skill folder, and does not copy what it points to', () => {
    const root = makeProject()
    const outside = makeProject({ 'secret.txt': 'do not copy' })
    const source = makeProject()
    writeFiles(source, { 'demo/SKILL.md': '---\nname: demo\ndescription: d\n---\nbody\n' })
    symlinkSync(join(outside, 'secret.txt'), join(source, 'demo/leak.txt'))

    const result = run(root, ['claude'], { skillsDir: source })

    expect(existsSync(join(root, '.claude/skills/demo/SKILL.md'))).toBe(true)
    expect(existsSync(join(root, '.claude/skills/demo/leak.txt'))).toBe(false)
    expect(result.text).toContain('leak.txt')
    expect(JSON.stringify(tree(root))).not.toContain('do not copy')
  })

  it('refuses a JSON file it cannot read, and says what to add by hand', () => {
    const root = makeProject({ '.mcp.json': '{ "mcpServers": { "mine": }' })
    const before = tree(root)

    const result = run(root, ['claude', 'cursor'])

    expect(result.refused).toBe(true)
    expect(tree(root)).toEqual(before)
    expect(result.text).toMatch(/refused\s+\.mcp\.json/)
    expect(result.text).toContain('"stone"')
  })

  it('refuses a JSON file whose mcpServers is not an object', () => {
    const root = makeProject({ '.mcp.json': JSON.stringify({ mcpServers: ['nope'] }) })

    expect(run(root, ['claude']).refused).toBe(true)
  })

  it('refuses a JSON file that is not an object at all', () => {
    const root = makeProject({ '.mcp.json': '[1, 2]' })

    expect(run(root, ['claude']).refused).toBe(true)
  })

  it('keeps the indentation of a JSON file it merges into', () => {
    const root = makeProject({ '.mcp.json': '{\n    "mcpServers": {\n        "mine": { "command": "x" }\n    }\n}\n' })

    run(root, ['claude'])

    expect(readFileSync(join(root, '.mcp.json'), 'utf-8')).toMatch(/^\{\n {4}"mcpServers": \{\n {8}"mine"/)
  })

  it('keeps a tab indentation and CRLF in a JSON file', () => {
    const root = makeProject({ '.mcp.json': '{\r\n\t"mcpServers": {}\r\n}\r\n' })

    run(root, ['claude'])

    const text = readFileSync(join(root, '.mcp.json'), 'utf-8')
    expect(text).toMatch(/^\{\r\n\t"mcpServers": \{\r\n\t\t"stone"/)
    expect(text.replaceAll('\r\n', '')).not.toContain('\n')
  })
})

describe('Codex project configuration (TOML)', () => {
  it('does not add a second stone server when the developer already declares one', () => {
    const own = '[mcp_servers.stone]\ncommand = "my-stone"\n'
    const root = makeProject({ '.codex/config.toml': own })

    const result = run(root, ['codex'])

    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(own)
    expect(result.entries.find((entry) => entry.path === '.codex/config.toml')).toMatchObject({ outcome: 'unchanged' })
  })

  it.each([
    ['[mcp_servers]\nstone = { command = "x" }\n'],
    ['mcp_servers = { stone = { command = "x" } }\n'],
    ['[mcp_servers."stone".env]\nA = "1"\n']
  ])('leaves alone a file shaped as %j and says what to add by hand', (own) => {
    const root = makeProject({ '.codex/config.toml': own })

    const result = run(root, ['codex'])

    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(own)
    expect(result.refused).toBe(false)
    expect(result.text).toContain('[mcp_servers.stone]')
  })

  it.each([
    ['[mcp_servers]\n'],
    ['  [ mcp_servers ]\n'],
    ['\t[mcp_servers]\nstone = {}\n'],
    ['mcp_servers = {}\n'],
    ['  mcp_servers=1\n'],
    ['mcp_servers\t=\t{}\n'],
    ['mcp_servers.stone.command = "x"\n'],
    ['mcp_servers . stone = { command = "x" }\n'],
    ['mcp_servers."stone".command = "x"\n'],
    ["mcp_servers.'stone'.command = \"x\"\n"],
    ['mcp_servers."stone" = { command = "x" }\n'],
    ["  mcp_servers . 'stone' . command = \"x\"\n"],
    ['model = "x"\nmcp_servers."stone".args = ["a"]\n'],
    ['mcp_servers.stone={}\n'],
    ['[mcp_servers.stone.env]\nA = "1"\n'],
    ['[ mcp_servers . stone . env ]\n'],
    ['[mcp_servers."stone".env]\n'],
    ["[mcp_servers.'stone'.env]\n"],
    ['model = "x"\n\n[mcp_servers]\n']
  ])('leaves alone a file with %j, which the block would collide with, and shows the entry', (own) => {
    const root = makeProject({ '.codex/config.toml': own })

    const result = run(root, ['codex'])

    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(own)
    expect(result.entries.find((entry) => entry.path === '.codex/config.toml')).toMatchObject({ outcome: 'skipped' })
    expect(result.text).toContain('it declares mcp_servers in a shape that is not merged automatically')
  })

  it.each([
    ['[mcp_servers.stone]\ncommand = "x"\n'],
    ['[ mcp_servers . stone ]\ncommand = "x"\n'],
    ['\t[mcp_servers."stone"]\n'],
    ["[mcp_servers.'stone']\n"],
    ['[mcp_servers.stone] # mine\n']
  ])('keeps a file that declares the stone server itself, %j, and says nothing about it', (own) => {
    const root = makeProject({ '.codex/config.toml': own })

    const result = run(root, ['codex'])

    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(own)
    expect(result.entries.find((entry) => entry.path === '.codex/config.toml')).toMatchObject({ outcome: 'unchanged', notes: [] })
  })

  it.each([
    ['[mcp_servers.mine]\ncommand = "node"\n'],
    ['# [mcp_servers]\n# mcp_servers = {}\n'],
    ['mcp_servers_extra = 1\n'],
    ['[mcp_servers.stonex]\n'],
    ['[mcp_servers.stone_x]\n'],
    ['mcp_servers.stonex = 1\n'],
    ['mcp_servers.stone_x = 1\n'],
    ['mcp_servers."stonex".command = "x"\n'],
    ["mcp_servers.'stone_x'.command = \"x\"\n"],
    ['mcp_servers."other".command = "x"\n'],
    ['mcp_servers."Stone".command = "x"\n'],
    ['key = "mcp_servers.\\"stone\\".command"\n'],
    ['key = "mcp_servers = {}"\n'],
    ['']
  ])('appends its block to a file that holds %j, which does not collide', (other) => {
    const root = makeProject({ '.codex/config.toml': other })

    const result = run(root, ['codex'])

    const text = readFileSync(join(root, '.codex/config.toml'), 'utf-8')
    expect(text.startsWith(other)).toBe(true)
    expect(text).toContain('[mcp_servers.stone]')
    expect(result.entries.find((entry) => entry.path === '.codex/config.toml')).toMatchObject({ outcome: 'updated' })
  })

  it('rewrites a block of its own even when what follows it would collide', () => {
    const root = makeProject({ '.codex/config.toml': 'model = "x"\n' })
    run(root, ['codex'], { version: '0.8.1' })
    const withBlock = readFileSync(join(root, '.codex/config.toml'), 'utf-8')
    writeFileSync(join(root, '.codex/config.toml'), `${withBlock}\n[mcp_servers]\n`)

    run(root, ['codex'], { version: '0.8.2' })

    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(`${withBlock.replace('version 0.8.1', 'version 0.8.2')}\n[mcp_servers]\n`)
  })

  it('rewrites only its own block when the version changes, and refuses a damaged one', () => {
    const root = makeProject({ '.codex/config.toml': 'model = "x"\n' })
    run(root, ['codex'], { version: '0.8.1' })
    const first = readFileSync(join(root, '.codex/config.toml'), 'utf-8')

    run(root, ['codex'], { version: '0.8.2' })
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf-8')).toBe(first.replace('version 0.8.1', 'version 0.8.2'))

    writeFileSync(join(root, '.codex/config.toml'), first.replace('# stone-js:end', ''))
    expect(run(root, ['codex']).refused).toBe(true)
  })

  it('says the project file is read only for a trusted project, and how to register by hand', () => {
    const root = makeProject()

    const result = run(root, ['codex'])

    expect(result.text).toContain('trusted')
    expect(result.text).toContain('codex mcp add stone -- npx stone mcp')
  })
})

describe('several assistants at once', () => {
  it('writes a file two assistants share once, and reports it once', () => {
    const root = makeProject()

    const result = run(root, ['claude', 'copilot', 'agents', 'codex', 'antigravity'])

    expect(result.entries.filter((entry) => entry.path === '.mcp.json')).toHaveLength(1)
    expect(result.entries.filter((entry) => entry.path === 'AGENTS.md')).toHaveLength(1)
    expect(result.entries.filter((entry) => entry.path === '.agents/skills/stone-js')).toHaveLength(1)
    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8')
    expect(agents.match(/stone-js:begin/g)).toHaveLength(1)
  })

  it('installs for every assistant and is still idempotent', () => {
    const root = makeProject()
    run(root, ASSISTANTS)
    const first = tree(root)

    const again = run(root, ASSISTANTS)

    expect(tree(root)).toEqual(first)
    expect(again.entries.every((entry) => entry.outcome === 'unchanged')).toBe(true)
    for (const assistant of ASSISTANTS) {
      expect(existsSync(join(root, EXPECTED[assistant].context))).toBe(true)
      expect(readdirSync(join(root, EXPECTED[assistant].skills)).sort()).toEqual(shippedSkills())
    }
  })
})

describe('a project inside a monorepo', () => {
  it('installs into the project it runs in and touches nothing above it', () => {
    const repo = makeProject({ 'pnpm-workspace.yaml': 'packages:\n  - apps/*\n', 'CLAUDE.md': '# Repo wide\n' })
    const app = join(repo, 'apps/api')
    writeFiles(app, { 'package.json': JSON.stringify({ name: 'api', dependencies: { '@stone-js/core': '^0.8.20' } }) })
    const before = tree(repo)

    run(app, ['claude', 'cursor'])

    const added = Object.keys(tree(repo)).filter((path) => before[path] === undefined)
    expect(added.length).toBeGreaterThan(0)
    expect(added.every((path) => path.startsWith('apps/api/'))).toBe(true)
    expect(tree(repo)['CLAUDE.md']).toBe('# Repo wide\n')
    expect(existsSync(join(repo, '.mcp.json'))).toBe(false)
    expect(readFileSync(join(app, 'CLAUDE.md'), 'utf-8')).toContain('`api`')
  })
})

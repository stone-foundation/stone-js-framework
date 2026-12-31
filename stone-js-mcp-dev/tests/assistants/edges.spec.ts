import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readInitRequest } from '../../src/assistants/options'
import { initForAssistants } from '../../src/assistants/install'
import { readProjectFacts } from '../../src/assistants/projectFacts'
import { renderContextBlock } from '../../src/assistants/contextBlock'
import { discoverSkills } from '../../src/assistants/skills'
import { cleanup, makeProject, makeTemp, realTools, tree, writeFiles } from './support'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

afterEach(cleanup)

const run = (root: string, extra: { force?: boolean, skillsDir?: string } = {}): ReturnType<typeof initForAssistants> => initForAssistants({ root, targets: ['claude'], tools: realTools(), ...extra })

/** A one-skill source folder, and where its files go once installed for Claude. */
function demoSource (extra: Record<string, string> = {}): string {
  const dir = makeTemp()
  writeFiles(dir, { 'demo/SKILL.md': '---\nname: demo\ndescription: A demo. Load when demoing.\n---\nbody\n', ...extra })
  return dir
}

describe('what is on disk is not always what was expected', () => {
  it('refuses, and writes nothing, when a file it must read is a folder', () => {
    const root = makeProject()
    mkdirSync(join(root, '.mcp.json'))
    const before = tree(root)

    const result = run(root)

    expect(result.refused).toBe(true)
    expect(result.text).toMatch(/refused\s+\.mcp\.json/)
    expect(result.text).toContain('EISDIR')
    expect(tree(root)).toEqual(before)
  })

  it('refuses a context file that is a folder', () => {
    const root = makeProject()
    mkdirSync(join(root, 'CLAUDE.md'))

    const result = run(root)

    expect(result.refused).toBe(true)
    expect(result.text).toContain('CLAUDE.md is not a file')
  })

  it('refuses a dangling symlink in the way, which would be a write to somewhere unknown', () => {
    const root = makeProject()
    symlinkSync(join(makeTemp(), 'does-not-exist'), join(root, 'CLAUDE.md'))

    expect(run(root).refused).toBe(true)
  })

  it('merges into a JSON file written on one line, and into one without a final newline', () => {
    const oneLine = makeProject({ '.mcp.json': '{"mcpServers":{"mine":{"command":"x"}}}' })

    run(oneLine)

    const text = readFileSync(join(oneLine, '.mcp.json'), 'utf-8')
    expect(JSON.parse(text).mcpServers.mine).toEqual({ command: 'x' })
    expect(text.startsWith('{\n  "mcpServers"')).toBe(true)
    expect(text.endsWith('}')).toBe(true)
  })

  it('reads a package.json that is valid JSON but not an object as having nothing in it', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), '[1, 2]')

    expect(readProjectFacts(root)).toMatchObject({ language: 'JavaScript', modules: [], scripts: [], esm: false })
  })

  it('ignores a field of package.json that is not a plain object', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', dependencies: 'nope', scripts: null }))

    expect(readProjectFacts(root).modules).toEqual([])
  })

  it('lists only adapters and tooling when the project has no other module', () => {
    const root = makeProject()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', dependencies: { '@stone-js/node-http-adapter': '^0.8.20' }, devDependencies: { '@stone-js/cli': '^0.8.20' } }))

    const block = renderContextBlock({ facts: readProjectFacts(root), skillsDir: '.claude/skills', skills: [], tools: [], version: '1' }).join('\n')

    expect(block).not.toContain('- Modules:')
    expect(block).toContain('- Adapters:')
    expect(block).toContain('- Tooling:')
  })
})

describe('options given without a metadata object', () => {
  it('are read from the flags alone', () => {
    const flags: Record<string, boolean> = { init: true, force: true }
    const bare = { getMetadataValue: <T>(key: string, fallback: T): T => (key in flags ? flags[key] as T : fallback) }

    expect(() => readInitRequest(bare)).toThrow(/--force applies to an assistant install/)
  })
})

describe('skills in unusual shapes', () => {
  it.each([
    ['an absolute path', '/etc/passwd'],
    ['a parent folder', '../../CLAUDE.md'],
    ['a current-folder segment', './SKILL.md'],
    ['an empty segment', 'a//b'],
    ['a backslash', 'a\\b']
  ])('does not trust a stamp that names %s, and never touches that file', (_label, file) => {
    const root = makeProject({ 'CLAUDE.md': 'precious' })
    const source = demoSource()
    run(root, { skillsDir: source })
    const stampPath = join(root, '.claude/skills/demo/.stone-js-install.json')
    const stamp = JSON.parse(readFileSync(stampPath, 'utf-8'))
    stamp.files[file] = 'f'.repeat(64)
    writeFileSync(stampPath, JSON.stringify(stamp))

    const result = run(root, { skillsDir: source })

    // A stamp that names a path outside the folder is not one this command wrote: the folder is not ours.
    expect(result.entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'skipped' })
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).toContain('precious')
    expect(existsSync(join(root, '.claude/skills/demo/SKILL.md'))).toBe(true)
  })

  it('does not delete a file a forged stamp points at, even when its hash matches', () => {
    const root = makeProject({ 'victim.txt': 'victim' })
    const source = demoSource()
    run(root, { skillsDir: source })
    const stampPath = join(root, '.claude/skills/demo/.stone-js-install.json')
    const stamp = JSON.parse(readFileSync(stampPath, 'utf-8'))
    stamp.files['../../../victim.txt'] = createHash('sha256').update('victim').digest('hex')
    writeFileSync(stampPath, JSON.stringify(stamp))

    run(root, { skillsDir: source })

    expect(readFileSync(join(root, 'victim.txt'), 'utf-8')).toBe('victim')
  })

  it('names a folder that holds exactly what it ships, so the developer knows --force adopts it', () => {
    const root = makeProject()
    const source = demoSource()
    run(root, { skillsDir: source })
    // As if copied by hand: the same files, no stamp.
    rmSync(join(root, '.claude/skills/demo/.stone-js-install.json'))

    const result = run(root, { skillsDir: source })

    expect(result.text).toContain('holds the files this skill ships but was not installed by stone mcp --init; --force takes it over')
    expect(run(root, { skillsDir: source, force: true }).entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'updated' })
    expect(run(root, { skillsDir: source }).entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'unchanged' })
  })

  it('keeps a file of its own that sits where a later version ships one, and says so', () => {
    const root = makeProject()
    const first = demoSource()
    run(root, { skillsDir: first })
    const second = demoSource({ 'demo/references/new.md': 'shipped' })
    writeFiles(root, { '.claude/skills/demo/references/new.md': 'the developer already had this' })

    const result = run(root, { skillsDir: second })

    expect(readFileSync(join(root, '.claude/skills/demo/references/new.md'), 'utf-8')).toBe('the developer already had this')
    expect(result.text).toContain('references/new.md was edited here and was kept')
  })

  it('does not read a socket or a pipe as a skill file', (context) => {
    context.skip(process.platform === 'win32', 'a named pipe is made with mkfifo, which Windows does not have')
    const source = demoSource()
    execFileSync('mkfifo', [join(source, 'demo/pipe')])

    const { skills } = discoverSkills(source)

    expect(skills[0].files.map((file) => file.path)).toEqual(['SKILL.md'])
  })

  it('reports a skill whose SKILL.md is a link, since it cannot be read as a skill', () => {
    const outside = makeTemp()
    writeFiles(outside, { 'SKILL.md': '---\nname: linked\ndescription: x\n---\n' })
    const source = makeTemp()
    mkdirSync(join(source, 'linked'))
    symlinkSync(join(outside, 'SKILL.md'), join(source, 'linked/SKILL.md'))

    const { skills, problems } = discoverSkills(source)

    expect(skills).toEqual([])
    expect(problems).toEqual([{ name: 'linked', reason: 'the name in SKILL.md (none) must match the folder name' }])
  })
})

describe('the report when nothing can be installed, or nothing is written', () => {
  it('says so when the package has no skills folder, and still installs the rest', () => {
    const root = makeProject()

    const result = run(root, { skillsDir: join(makeTemp(), 'missing') })

    expect(result.text).toMatch(/skipped\s+skills\b/)
    expect(result.text).toContain('no skills folder at')
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf-8')).not.toContain('### Skills')
    expect(result.refused).toBe(false)
  })

  it('explains a refusal in a dry run as what a real run would do', () => {
    const root = makeProject({ 'CLAUDE.md': '<!-- stone-js:end -->\n' })

    const result = initForAssistants({ root, targets: ['claude'], tools: realTools(), dryRun: true })

    expect(result.refused).toBe(true)
    expect(result.text).toContain('refused, a real run would write nothing')
  })

  it('refuses a context file that is a pipe, which it must never open', (context) => {
    context.skip(process.platform === 'win32', 'a named pipe is made with mkfifo, which Windows does not have')
    const root = makeProject()
    execFileSync('mkfifo', [join(root, 'CLAUDE.md')])

    expect(run(root).text).toContain('CLAUDE.md is not a file')
  })

  it('skips a skill whose destination is a pipe', (context) => {
    context.skip(process.platform === 'win32', 'a named pipe is made with mkfifo, which Windows does not have')
    const root = makeProject()
    mkdirSync(join(root, '.claude/skills'), { recursive: true })
    execFileSync('mkfifo', [join(root, '.claude/skills/demo')])

    const result = run(root, { skillsDir: demoSource() })

    expect(result.entries.find((entry) => entry.path === '.claude/skills/demo')).toMatchObject({ outcome: 'skipped', notes: ['a file with this name is in the way'] })
  })
})

import { ASSISTANT_IDS, TARGETS } from '../../src/assistants/targets'
import { readInitRequest } from '../../src/assistants/options'
import { McpDevError } from '../../src/errors/McpDevError'

/** An event reduced to what the options reader uses. */
const source = (flags: Record<string, unknown>): Parameters<typeof readInitRequest>[0] => ({
  metadata: flags,
  getMetadataValue: <T>(key: string, fallback: T): T => (key in flags ? flags[key] as T : fallback)
})

describe('readInitRequest', () => {
  it('asks for nothing when --init is given alone, so the command registers .mcp.json as before', () => {
    expect(readInitRequest(source({ init: true }))).toBeUndefined()
    expect(readInitRequest(source({ init: true, name: 'x', quiet: true }))).toBeUndefined()
  })

  it('ignores the keys the CLI adapter adds next to the parsed flags', () => {
    const adapter = { _extra: [], _script: 'stone', _task: 'mcp' }
    expect(readInitRequest(source({ init: true, ...adapter }))).toBeUndefined()
    expect(readInitRequest(source({ init: true, claude: true, ...adapter }))?.targets).toEqual(['claude'])
  })

  it('refuses a word where a flag belongs, and says which flags exist', () => {
    expect(() => readInitRequest(source({ init: true, _extra: ['claude'] }))).toThrow(/Unexpected argument claude\. Name an assistant with --claude/)
    expect(() => readInitRequest(source({ init: true, _extra: ['a', 'b'] }))).toThrow(/Unexpected arguments a, b\./)
    expect(readInitRequest(source({ _extra: ['claude'] }))).toBeUndefined()
  })

  it('names a mistyped option once, not under both spellings yargs gives it', () => {
    expect(() => readInitRequest(source({ init: true, 'dry-runn': true, dryRunn: true }))).toThrow(/Unknown option --dry-runn for stone mcp --init\./)
    expect(() => readInitRequest(source({ init: true, mcpName: true }))).toThrow(/Unknown option --mcpName for/)
  })

  it('asks for nothing when no option of the install is given', () => {
    expect(readInitRequest(source({}))).toBeUndefined()
    expect(readInitRequest({ getMetadataValue: (_key, fallback) => fallback })).toBeUndefined()
  })

  it('names the assistants asked for, in the order the table lists them', () => {
    expect(readInitRequest(source({ init: true, cursor: true, claude: true }))).toEqual({ targets: ['claude', 'cursor'], dryRun: false, force: false })
  })

  it('reads --dry-run however the arguments spell it', () => {
    expect(readInitRequest(source({ init: true, claude: true, 'dry-run': true }))?.dryRun).toBe(true)
    expect(readInitRequest(source({ init: true, claude: true, dryRun: true }))?.dryRun).toBe(true)
  })

  it('treats an option given as false as not given', () => {
    expect(readInitRequest(source({ init: true, claude: false }))).toBeUndefined()
  })

  it('expands --all to every assistant', () => {
    expect(readInitRequest(source({ init: true, all: true, force: true }))).toEqual({ targets: ASSISTANT_IDS, dryRun: false, force: true })
  })
})

const FLAGS = '--claude, --cursor, --codex, --copilot, --gemini, --antigravity, --agents, --all'
const HOW = `Name an assistant with ${FLAGS}, and add --dry-run or --force if you want.`

describe('readInitRequest refuses what means nothing, with the whole message', () => {
  it.each([
    ['one assistant flag without --init', { claude: true }, '--claude only applies together with --init.'],
    ['one switch without --init', { force: true }, '--force only applies together with --init.'],
    ['--dry-run in its two spellings without --init', { 'dry-run': true, dryRun: true }, '--dry-run only applies together with --init.'],
    ['--all without --init', { all: true }, '--all only applies together with --init.'],
    ['several flags without --init, in the order they are listed', { force: true, dryRun: true, all: true, codex: true, claude: true }, '--claude, --codex, --all, --dry-run, --force only apply together with --init.'],
    ['an option nobody declared', { init: true, claude: true, typo: true }, `Unknown option --typo for stone mcp --init. ${HOW}`],
    ['several options nobody declared', { init: true, typo: true, other: 1 }, `Unknown option --typo, --other for stone mcp --init. ${HOW}`],
    ['a word where a flag belongs', { init: true, _extra: ['claude'] }, `Unexpected argument claude. ${HOW}`],
    ['several words where flags belong', { init: true, _extra: ['claude', 3, 'x'] }, `Unexpected arguments claude, 3, x. ${HOW}`],
    ['--all next to one assistant', { init: true, all: true, claude: true }, '--all already installs for every assistant: remove --claude.'],
    ['--all next to several assistants', { init: true, all: true, cursor: true, claude: true }, '--all already installs for every assistant: remove --claude, --cursor.'],
    ['--dry-run with no assistant', { init: true, dryRun: true }, `--dry-run applies to an assistant install: name an assistant with ${FLAGS}.`],
    ['--force with no assistant', { init: true, force: true }, `--force applies to an assistant install: name an assistant with ${FLAGS}.`],
    ['both switches with no assistant', { init: true, force: true, 'dry-run': true }, `--dry-run, --force apply to an assistant install: name an assistant with ${FLAGS}.`]
  ])('%s', (_label, flags, message) => {
    let error: unknown
    try { readInitRequest(source(flags)) } catch (caught) { error = caught }

    expect(error).toBeInstanceOf(McpDevError)
    expect((error as Error).message).toBe(message)
  })

  it.each([
    ['--init alone', { init: true }],
    ['--init with an option of the command that is not an assistant', { init: true, name: 'x', quiet: true, help: false, version: false }],
    ['nothing at all', {}],
    ['a word with no --init, which is the command\'s to read', { _extra: ['claude'] }],
    ['--init with the keys the adapter adds, and nothing else', { init: true, _task: 'mcp', _script: 'stone', _extra: [] }],
    ['--init with an option and its other spelling', { init: true, 'dry-run': false, dryRun: false }]
  ])('asks for nothing for %s', (_label, flags) => {
    expect(readInitRequest(source(flags))).toBeUndefined()
  })

  it('reads the assistants and the switches together', () => {
    expect(readInitRequest(source({ init: true, gemini: true, agents: true, 'dry-run': true, force: true }))).toEqual({ targets: ['gemini', 'agents'], dryRun: true, force: true })
    expect(readInitRequest(source({ init: true, all: true, dryRun: true }))).toEqual({ targets: ASSISTANT_IDS, dryRun: true, force: false })
  })
})

describe('the assistants', () => {
  it('are the seven whose documentation says where a project keeps its files, each with a flag', () => {
    expect(ASSISTANT_IDS).toEqual(['claude', 'cursor', 'codex', 'copilot', 'gemini', 'antigravity', 'agents'])
    for (const id of ASSISTANT_IDS) { expect(TARGETS[id].id).toBe(id) }
  })
})

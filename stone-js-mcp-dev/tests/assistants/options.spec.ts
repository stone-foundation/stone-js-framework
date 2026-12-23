import { ASSISTANT_IDS, TARGETS } from '../../src/assistants/targets'
import { readInitRequest } from '../../src/assistants/options'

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

describe('the assistants', () => {
  it('are the seven whose documentation says where a project keeps its files, each with a flag', () => {
    expect(ASSISTANT_IDS).toEqual(['claude', 'cursor', 'codex', 'copilot', 'gemini', 'antigravity', 'agents'])
    for (const id of ASSISTANT_IDS) { expect(TARGETS[id].id).toBe(id) }
  })
})

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { McpDevError } from '../../src/errors/McpDevError'
import { CheckCommand, checkCommandOptions } from '../../src/commands/CheckCommand'
import { validate } from './support/jsonSchema'
import { readFileSync } from 'node:fs'

const runBuilderStep = vi.fn()

// The build is the CLI's own business and has its own tests. Everything else is real: the entry is
// written by the command, woven by the CLI's injector, and run in a child process that assembles a
// real application with the framework this package is built against.
vi.mock('@stone-js/cli', async (importOriginal) => ({ ...(await importOriginal<object>()), runBuilderStep: (...args: unknown[]) => runBuilderStep(...args) }))

const schema = JSON.parse(readFileSync(new URL('../../check.schema.json', import.meta.url), 'utf-8'))
const built = existsSync(new URL('../../dist/index.js', import.meta.url))
const packageRoot = new URL('../..', import.meta.url).pathname

/** What a build leaves in `.stone`: the application's modules, as ESM the entry can import. */
const application = (extra: string = ''): string => [
  "import { defineStoneApp } from '@stone-js/core'",
  "import { defineRoutes, routerBlueprint } from '@stone-js/router'",
  "import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'",
  "export const App = defineStoneApp({ name: 'Built' }, [routerBlueprint, nodeHttpAdapterBlueprint])",
  "export const Routes = defineRoutes([[() => 'ok', { path: '/ok', method: 'GET' }]])",
  extra
].join('\n')

let root: string
let stdout: string[]
let exits: number[]

/** The CLI's context and the event carrying the flags, as the console hands them over. */
const context = (blueprint: Record<string, unknown> = {}): any => ({ blueprint: { get: (key: string, fallback: unknown) => key in blueprint ? blueprint[key] : fallback } })
const event = (flags: Record<string, unknown> = {}): any => ({ getMetadataValue: (key: string, fallback: unknown) => key in flags ? flags[key] : fallback })

/** A build that writes the application where the CLI's build writes it. */
const buildWrites = (source: string) => async (): Promise<void> => {
  mkdirSync(join(root, '.stone'), { recursive: true })
  writeFileSync(join(root, '.stone', 'modules.mjs'), source)
}

beforeEach(() => {
  // Inside the package, outside node_modules: the entry resolves `@stone-js/*` from here, and the
  // package resolves to itself by name.
  root = mkdtempSync(join(packageRoot, 'tests', '.check-'))
  stdout = []
  exits = []
  runBuilderStep.mockReset()
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  vi.spyOn(process, 'exit').mockImplementation(((code?: number) => { exits.push(code ?? 0) }) as never)
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string, callback?: () => void) => { stdout.push(String(chunk)); callback?.(); return true }) as never)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

describe('the check command', () => {
  it('is named check, and declares --json and --strict', () => {
    const option = vi.fn().mockReturnThis()

    checkCommandOptions.options?.({ option } as any)

    expect(checkCommandOptions.name).toBe('check')
    expect(checkCommandOptions.desc).toContain('without starting any adapter')
    expect(option).toHaveBeenCalledWith('json', expect.objectContaining({ type: 'boolean', desc: expect.stringContaining('check.schema.json') }))
    expect(option).toHaveBeenCalledWith('strict', expect.objectContaining({ type: 'boolean' }))
  })

  it('throws when it is created without the console context', () => {
    expect(() => new CheckCommand(undefined as any)).toThrow(McpDevError)
  })
})

describe.skipIf(!built)('stone check, from the build to the exit code', () => {
  it('builds, assembles the application in a process of its own, and exits 0 when it is in order', async () => {
    runBuilderStep.mockImplementation(buildWrites(application()))

    await new CheckCommand(context()).handle(event())

    expect(runBuilderStep).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'console')
    expect(stdout.join('')).toContain('stone check for Built (node_http)')
    expect(stdout.join('')).toContain('Passed: 0 errors, 0 warnings, 0 infos.')
    expect(exits).toEqual([0])
  }, 30_000)

  it('prints one JSON document and nothing else on stdout under --json, whatever the build prints', async () => {
    const written: string[] = []
    const error = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
    const log = console.log
    runBuilderStep.mockImplementation(async () => {
      console.log('BUILD BANNER')
      console.info('BUILD PROGRESS')
      await buildWrites(application("export const Typo = { stone: { kernal: { x: 1 } } }"))()
    })

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(stdout).toHaveLength(1)
    const report = JSON.parse(stdout[0])
    expect(validate(report, schema)).toEqual([])
    expect(report.findings.map((finding: any) => finding.code)).toEqual(['STONE_CHECK_UNKNOWN_KEY'])
    expect(stdout[0]).not.toContain('BUILD')
    expect(written).toEqual(expect.arrayContaining(['BUILD BANNER', 'BUILD PROGRESS']))
    expect(console.log).toBe(log)
    expect(exits).toEqual([0])
    error.mockRestore()
  }, 30_000)

  it('exits 1 when the application has an error, and 1 for a warning under --strict', async () => {
    runBuilderStep.mockImplementation(buildWrites("import { defineStoneApp } from '@stone-js/core'\nexport const App = defineStoneApp({ name: 'Bare' })\nexport const Handler = { stone: { kernel: { eventHandler: () => 'ok' } } }"))

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(JSON.parse(stdout[0]).findings.map((finding: any) => finding.code)).toEqual(['STONE_CHECK_NO_ADAPTER'])
    expect(exits).toEqual([1])

    stdout = []
    exits = []
    runBuilderStep.mockImplementation(buildWrites(application('export const Typo = { stone: { loger: {} } }')))
    await new CheckCommand(context()).handle(event({ json: true, strict: true }))

    expect(JSON.parse(stdout[0])).toMatchObject({ ok: false, strict: true, summary: { errors: 0, warnings: 1 } })
    expect(exits).toEqual([1])
  }, 30_000)

  it('weaves in what the CLI plugins contribute, the modules and the blueprint statements', async () => {
    mkdirSync(join(root, '.stone', 'plugins'), { recursive: true })
    writeFileSync(join(root, '.stone', 'plugins', 'extra.mjs'), 'export const extra = { stone: { loger: { level: "info" } } }\n')
    runBuilderStep.mockImplementation(buildWrites(application()))

    await new CheckCommand(context({
      'stone.builder.pluginModules': ['./plugins/extra.mjs'],
      'stone.builder.pluginBlueprints': ["blueprint.set('stone.kernal.x', 1)"]
    })).handle(event({ json: true }))

    expect(JSON.parse(stdout[0]).findings.map((finding: any) => finding.where)).toEqual(['stone.kernal', 'stone.loger'])
  }, 30_000)

  it('exits 2 and says why when the application cannot be built', async () => {
    runBuilderStep.mockRejectedValue(new Error('Cannot find module "./app/Missing"'))

    await new CheckCommand(context()).handle(event({ json: true }))

    const report = JSON.parse(stdout[0])
    expect(validate(report, schema)).toEqual([])
    expect(report.ran).toBe(false)
    expect(report.error.message).toBe('The application could not be built: Cannot find module "./app/Missing"')
    expect(report.error.fix).toContain('`stone build`')
    expect(exits).toEqual([2])
  })

  it('does not put the NUL character of a bundler\'s virtual module in the message', async () => {
    runBuilderStep.mockRejectedValue(new Error('Could not load \u0000stone:multi-entry: Unexpected token'))

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(JSON.parse(stdout[0]).error.message).toBe('The application could not be built: Could not load stone:multi-entry: Unexpected token')
  })

  it('takes anything the build throws for a reason', async () => {
    runBuilderStep.mockRejectedValue('plain text')

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(JSON.parse(stdout[0]).error.message).toBe('The application could not be built: plain text')
  })

  it('exits 2 and says how the process ended when it dies before it reports', async () => {
    runBuilderStep.mockImplementation(buildWrites('process.exit(7)\n'))

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(JSON.parse(stdout[0]).error.message).toContain('exited with code 7 before it reported anything')
    expect(exits).toEqual([2])
  }, 30_000)

  it('reports an error the application throws while it loads as a finding, not as a crash', async () => {
    runBuilderStep.mockImplementation(buildWrites("throw new Error('the database url is not set')\n"))

    await new CheckCommand(context()).handle(event({ json: true }))

    const report = JSON.parse(stdout[0])
    expect(report.findings[0]).toMatchObject({ code: 'STONE_CHECK_BOOT_FAILED', severity: 'error' })
    expect(report.findings[0].message).toContain('the database url is not set')
    expect(exits).toEqual([1])
  }, 30_000)

  it('hands console back to the application when the build throws under --json', async () => {
    const log = console.log
    runBuilderStep.mockRejectedValue(new Error('boom'))

    await new CheckCommand(context()).handle(event({ json: true }))

    expect(console.log).toBe(log)
  })
})

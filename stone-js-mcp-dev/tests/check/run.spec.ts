import { readFileSync } from 'node:fs'
import { McpDevError } from '../../src/errors/McpDevError'
import { runCheck } from '../../src/check/run'
import { boot, declarative, imperative } from './support/apps'
import { validate } from './support/jsonSchema'
import { makeProject, removeProjects } from './support/project'

const schema = JSON.parse(readFileSync(new URL('../../check.schema.json', import.meta.url), 'utf-8'))

const inOrder = (): string => makeProject({ 'package.json': { scripts: { test: 'stone test' } } })

afterEach(removeProjects)

describe.each([['declarative', declarative], ['imperative', imperative]])('runCheck on a %s application', (_flavour, apps) => {
  it('exits 0 and says it passed when the application is in order', async () => {
    const { output, code } = await runCheck({ cwd: inOrder(), json: false, strict: false, boot: async () => await boot(apps().passing) })

    expect(code).toBe(0)
    expect(output).toContain('Passed: 0 errors, 0 warnings, 0 infos.')
  })

  it('exits 1 and says what to do when the application has an error', async () => {
    const { output, code } = await runCheck({ cwd: inOrder(), json: false, strict: false, boot: async () => await boot(apps().noAdapter) })

    expect(code).toBe(1)
    expect(output).toContain('STONE_CHECK_NO_ADAPTER')
    expect(output).toContain('fix:')
    expect(output).toContain('Failed: 1 error')
  })

  it('prints one JSON document that follows the schema, and nothing else, under --json', async () => {
    const { output, code } = await runCheck({ cwd: inOrder(), json: true, strict: false, boot: async () => await boot(apps().noAdapter) })
    const report = JSON.parse(output)

    expect(code).toBe(1)
    expect(output.endsWith('}\n')).toBe(true)
    expect(validate(report, schema)).toEqual([])
    expect(report.findings.map((entry: any) => entry.code)).toEqual(['STONE_CHECK_NO_ADAPTER'])
    expect(report.app.name).toBe('NoAdapter')
  })

  it('exits 0 on a warning, and 1 on the same warning under --strict', async () => {
    const run = async (strict: boolean): Promise<{ output: string, code: number }> =>
      await runCheck({ cwd: inOrder(), json: true, strict, boot: async () => await boot(apps().misspeltKeys) })

    const lenient = await run(false)
    const strict = await run(true)

    expect(lenient.code).toBe(0)
    expect(JSON.parse(lenient.output)).toMatchObject({ ok: true, strict: false, summary: { errors: 0, warnings: 2 } })
    expect(strict.code).toBe(1)
    expect(JSON.parse(strict.output)).toMatchObject({ ok: false, strict: true })
  })

  it('reports the application that failed to assemble as a finding, with exit code 1, and says it is partial', async () => {
    const { output, code } = await runCheck({ cwd: inOrder(), json: true, strict: false, boot: async () => await boot(apps().noEventHandler) })
    const report = JSON.parse(output)

    expect(code).toBe(1)
    expect(report.partial).toBe(true)
    expect(report.findings.map((entry: any) => entry.code)).toEqual(['STONE_CHECK_NO_EVENT_HANDLER', 'STONE_CHECK_INCOMPLETE'])
  })
})

describe('runCheck when the check cannot run', () => {
  it('exits 2, and says why and what to do, in the JSON document', async () => {
    const failing = async (): Promise<never> => {
      throw new McpDevError('The application could not be built: Cannot find module', { code: 'STONE_CHECK_COULD_NOT_RUN', metadata: { fix: 'Run `stone build`.' } })
    }
    const { output, code } = await runCheck({ cwd: inOrder(), json: true, strict: true, boot: failing })
    const report = JSON.parse(output)

    expect(code).toBe(2)
    expect(validate(report, schema)).toEqual([])
    expect(report).toMatchObject({
      ran: false,
      ok: false,
      strict: true,
      error: { code: 'STONE_CHECK_COULD_NOT_RUN', message: 'The application could not be built: Cannot find module', fix: 'Run `stone build`.' }
    })
  })

  it('says it in words when it is not asked for JSON', async () => {
    const { output, code } = await runCheck({
      cwd: inOrder(),
      json: false,
      strict: false,
      boot: async () => { throw new McpDevError('No entry.', { metadata: { fix: 'Write one.' } }) }
    })

    expect(code).toBe(2)
    expect(output).toBe('stone check could not run.\n\n  No entry.\n  fix: Write one.\n')
  })

  it('names a generic fix when the error does not carry one, and takes any thrown value for a reason', async () => {
    const plain = await runCheck({ cwd: inOrder(), json: true, strict: false, boot: async () => { throw new Error('disk full') } })
    const text = await runCheck({ cwd: inOrder(), json: true, strict: false, boot: async () => { throw 'plain text' } }) // eslint-disable-line no-throw-literal

    expect(JSON.parse(plain.output).error).toEqual({
      code: 'STONE_CHECK_COULD_NOT_RUN',
      message: 'disk full',
      fix: 'Run `stone check` again, and read what it printed on stderr.'
    })
    expect(JSON.parse(text.output).error.message).toBe('plain text')
  })

  it.each([
    ['a number', 5],
    ['an object', { text: 'x' }],
    ['nothing', undefined]
  ])('names the generic fix when the fix the error carries is %s and not text', async (_label, fix) => {
    const { output } = await runCheck({
      cwd: inOrder(),
      json: true,
      strict: false,
      boot: async () => { throw new McpDevError('No entry.', { metadata: { fix } }) }
    })

    expect(JSON.parse(output).error.fix).toBe('Run `stone check` again, and read what it printed on stderr.')
  })

  it('exits 2 when the project cannot be read', async () => {
    const { code, output } = await runCheck({ cwd: '/nowhere/at/all', json: true, strict: false, boot: async () => await boot(declarative().passing) })

    expect(code).toBe(2)
    expect(JSON.parse(output).ran).toBe(false)
  })
})

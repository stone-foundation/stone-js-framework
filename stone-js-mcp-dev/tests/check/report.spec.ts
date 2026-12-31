import { readFileSync } from 'node:fs'
import { check } from '../../src/check/checker'
import { readProject } from '../../src/check/project'
import { buildReport, exitCodeOf, failedReport, formatReport } from '../../src/check/report'
import type { Finding } from '../../src/check/declarations'
import { boot, declarative, imperative } from './support/apps'
import { validate } from './support/jsonSchema'
import { makeProject, removeProjects } from './support/project'

const schema = JSON.parse(readFileSync(new URL('../../check.schema.json', import.meta.url), 'utf-8'))

const finding = (severity: Finding['severity'], code: string = 'STONE_CHECK_SOMETHING'): Finding => ({
  code, severity, message: 'It is wrong.', fix: 'Fix it.', docs: '/docs/start/troubleshooting', where: 'stone.somewhere'
})

afterEach(removeProjects)

describe('the schema validator the report is held to', () => {
  const report = buildReport([finding('error')])

  it('accepts a report', () => {
    expect(validate(report, schema)).toEqual([])
  })

  it.each([
    ['a missing field', Object.fromEntries(Object.entries(report).filter(([key]) => key !== 'summary')), 'missing summary'],
    ['a field it does not know', { ...report, extra: 1 }, 'unexpected extra'],
    ['the wrong version', { ...report, schemaVersion: 2 }, 'expected 1'],
    ['the wrong type', { ...report, ok: 'yes' }, 'expected boolean'],
    ['a finding with no fix', { ...report, findings: [{ ...finding('error'), fix: '' }] }, 'shorter than 1'],
    ['a finding with a code that is not ours', { ...report, findings: [{ ...finding('error'), code: 'OTHER' }] }, 'does not match'],
    ['a docs pointer that is not a docs path', { ...report, findings: [{ ...finding('error'), docs: 'https://x.dev' }] }, 'does not match'],
    ['a severity that does not exist', { ...report, findings: [{ ...finding('error'), severity: 'fatal' }] }, 'is not one of'],
    ['a negative count', { ...report, summary: { errors: -1, warnings: 0, infos: 0 } }, 'below 0'],
    ['a count that is not a whole number', { ...report, summary: { errors: 1.5, warnings: 0, infos: 0 } }, 'expected integer'],
    ['a check that did not run and says nothing about why', { ...report, ran: false, ok: false }, 'missing error'],
    ['a check that did not run and passed', { ...failedReport('x', 'y'), ok: true }, 'expected false']
  ])('refuses %s', (_name, value, message) => {
    expect(validate(value, schema).join('\n')).toContain(message)
  })
})

describe('buildReport', () => {
  it('counts the findings by severity and passes when there is no error', () => {
    const report = buildReport([finding('warning'), finding('warning'), finding('info')])

    expect(report).toEqual({
      schemaVersion: 1,
      ran: true,
      ok: true,
      strict: false,
      summary: { errors: 0, warnings: 2, infos: 1 },
      findings: [finding('warning'), finding('warning'), finding('info')]
    })
  })

  it('fails on an error', () => {
    expect(buildReport([finding('error'), finding('warning')]).ok).toBe(false)
  })

  it('fails on a warning only under strict', () => {
    expect(buildReport([finding('warning')], { strict: false }).ok).toBe(true)
    expect(buildReport([finding('warning')], { strict: true })).toMatchObject({ ok: false, strict: true })
  })

  it('does not fail on an info, strict or not', () => {
    expect(buildReport([finding('info')], { strict: true }).ok).toBe(true)
  })

  it('names the application it checked, with what is known about it', () => {
    const report = buildReport([], { snapshot: { complete: true, context: { platform: 'node_http', env: 'production', nodeEnv: 'test', name: 'Tasks', stone: {} } } })

    expect(report.app).toEqual({ name: 'Tasks', platform: 'node_http', env: 'production' })
    expect(report.partial).toBeUndefined()
  })

  it('names only what is known, and nothing when nothing is', () => {
    const named = buildReport([], { snapshot: { complete: true, context: { name: 'Tasks', stone: {} } as any } })
    const anonymous = buildReport([], { snapshot: { complete: true, context: { stone: {} } as any } })
    const none = buildReport([], { snapshot: { complete: false } })

    expect(named.app).toEqual({ name: 'Tasks' })
    expect(anonymous.app).toBeUndefined()
    expect(none.app).toBeUndefined()
  })

  it('says when the application could not be assembled', () => {
    expect(buildReport([], { snapshot: { complete: false } }).partial).toBe(true)
  })
})

describe('failedReport and exitCodeOf', () => {
  it('says why the check could not run, and asks for exit code 2', () => {
    const report = failedReport('The build failed.', 'Run `stone build`.', true)

    expect(report).toEqual({
      schemaVersion: 1,
      ran: false,
      ok: false,
      strict: true,
      summary: { errors: 0, warnings: 0, infos: 0 },
      findings: [],
      error: { code: 'STONE_CHECK_COULD_NOT_RUN', message: 'The build failed.', fix: 'Run `stone build`.' }
    })
    expect(exitCodeOf(report)).toBe(2)
    expect(validate(report, schema)).toEqual([])
  })

  it('is not strict unless it is told so', () => {
    expect(failedReport('x', 'y').strict).toBe(false)
  })

  it('asks for 0 when it passed, and 1 when it found something that fails the check', () => {
    expect(exitCodeOf(buildReport([finding('warning')]))).toBe(0)
    expect(exitCodeOf(buildReport([finding('error')]))).toBe(1)
    expect(exitCodeOf(buildReport([finding('warning')], { strict: true }))).toBe(1)
  })
})

describe('formatReport', () => {
  it('writes each finding with where it is, what to do and where to read about it', () => {
    const text = formatReport(buildReport([finding('error', 'STONE_CHECK_NO_ADAPTER'), finding('warning'), finding('info')]))

    expect(text).toBe([
      'stone check',
      '',
      'error  STONE_CHECK_NO_ADAPTER',
      '  It is wrong.',
      '  where: stone.somewhere',
      '  fix:   Fix it.',
      '  docs:  /docs/start/troubleshooting',
      '',
      'warning  STONE_CHECK_SOMETHING',
      '  It is wrong.',
      '  where: stone.somewhere',
      '  fix:   Fix it.',
      '  docs:  /docs/start/troubleshooting',
      '',
      'info  STONE_CHECK_SOMETHING',
      '  It is wrong.',
      '  where: stone.somewhere',
      '  fix:   Fix it.',
      '  docs:  /docs/start/troubleshooting',
      '',
      'Failed: 1 error, 1 warning, 1 info.',
      ''
    ].join('\n'))
  })

  it('says so when everything is in order, and names the application', () => {
    const text = formatReport(buildReport([], { snapshot: { complete: true, context: { platform: 'node_http', env: 'production', nodeEnv: 'test', name: 'Tasks', stone: {} } } }))

    expect(text).toBe('stone check for Tasks (node_http)\n\nPassed: 0 errors, 0 warnings, 0 infos.\n')
  })

  it('names the application by its platform alone when it has no name', () => {
    const text = formatReport(buildReport([], { snapshot: { complete: true, context: { platform: 'node_http', stone: {} } as any } }))

    expect(text.split('\n')[0]).toBe('stone check for (node_http)')
  })

  it('says what strict means when it was on, and that some checks were skipped when they were', () => {
    const text = formatReport(buildReport([finding('warning')], { strict: true, snapshot: { complete: false } }))

    expect(text).toContain('The application could not be assembled, so some checks were skipped.')
    expect(text).toContain('Failed (strict: warnings count): 0 errors, 1 warning, 0 infos.')
  })

  it('says why a check could not run, and what to do', () => {
    expect(formatReport(failedReport('The build failed.', 'Run `stone build`.'))).toBe(
      'stone check could not run.\n\n  The build failed.\n  fix: Run `stone build`.\n'
    )
  })

  it('does not fail on a report that could not run and carries no error', () => {
    const text = formatReport({ ...failedReport('x', 'y'), error: undefined })

    expect(text).toContain('Unknown reason.')
    expect(text).toContain('fix: Run it again.')
  })
})

describe('what `stone check --json` prints for real applications', () => {
  it.each([
    ['declarative', declarative],
    ['imperative', imperative]
  ])('is valid against the schema, for every %s application', async (_flavour, apps) => {
    const project = readProject(makeProject({ 'package.json': { scripts: {} } }))

    for (const modules of Object.values(apps())) {
      const snapshot = await boot(modules)
      const report = buildReport(check(snapshot, project), { snapshot })

      expect(validate(report, schema)).toEqual([])
      expect(JSON.parse(JSON.stringify(report))).toEqual(report)
    }
  })

  it('never prints an em dash or an en dash, so that the output is safe to paste anywhere', async () => {
    for (const modules of Object.values(declarative())) {
      const snapshot = await boot(modules)

      expect(formatReport(buildReport(check(snapshot, readProject(makeProject({}))), { snapshot }))).not.toMatch(/[\u2013\u2014]/)
    }
  })
})

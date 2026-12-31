import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The check that checks the check. `scripts/check-spec-coverage.mjs` is what stops a criterion from
 * silently losing its test, so what it promises is tested here, on small projects built for the
 * purpose. These are not acceptance tests (they describe a tool, not a feature), which is why they
 * live outside `tests/acceptance` and do not cite criterion ids.
 */

const SCRIPT = fileURLToPath(new URL('../scripts/check-spec-coverage.mjs', import.meta.url))

const SPEC = `# 001: Demo

## Acceptance criteria

### AC-1: the first behaviour

### AC-2: the second behaviour
`

let root: string

/** Build a project with one spec and the given acceptance test source, and run the check on it. */
function check (testSource: string | undefined, spec: string = SPEC): { status: number | null, output: string } {
  mkdirSync(join(root, 'specs'), { recursive: true })
  writeFileSync(join(root, 'specs', '001-demo.md'), spec)
  if (testSource !== undefined) {
    mkdirSync(join(root, 'tests', 'acceptance'), { recursive: true })
    writeFileSync(join(root, 'tests', 'acceptance', 'demo.spec.ts'), testSource)
  }
  const run = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' })
  return { status: run.status, output: String(run.stdout) + String(run.stderr) }
}

describe('spec:check', () => {
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'spec-check-')) })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  // What the check answers for one acceptance test file: its exit status, and a line of its report.
  it.each<[string, string | undefined, number, string]>([
    [
      'passes when every criterion has a test and every test cites a criterion',
      "it('AC-1: first', () => {})\nit('AC-2: second', () => {})\n",
      0,
      '2/2 criteria covered'
    ],
    [
      'fails and names a criterion that has no test',
      "it('AC-1: first', () => {})\n",
      1,
      'AC-2 (the second behaviour) has no test'
    ],
    [
      'fails and names a test that cites an id the spec does not define',
      "it('AC-1: first', () => {})\nit('AC-2: second', () => {})\nit('AC-7: stray', () => {})\n",
      1,
      'cites AC-7, which specs/001-demo.md does not define'
    ],
    [
      'fails on an `only` that would stop the other tests from running',
      "it.only('AC-1: first', () => {})\nit('AC-2: second', () => {})\n",
      1,
      '`only` on "AC-1: first"'
    ],
    [
      'fails when a spec has no acceptance test file at all',
      undefined,
      1,
      'has no acceptance test file. Expected tests/acceptance/demo.spec.ts'
    ]
  ])('%s', (_title, testSource, status, reported) => {
    const run = check(testSource)

    expect(run.status).toBe(status)
    expect(run.output).toContain(reported)
  })

  it('does not count a skipped test, a todo or a commented-out test', () => {
    const run = check("it.skip('AC-1: first', () => {})\n// it('AC-2: second', () => {})\n")

    expect(run.status).toBe(1)
    expect(run.output).toContain('AC-1 is skipped or marked todo')
    expect(run.output).toContain('AC-2 (the second behaviour) has no test')
  })

  it('cannot run without a specs directory', () => {
    const run = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' })

    expect(run.status).toBe(2)
    expect(run.stderr).toContain('There is no specs/ directory')
  })
})

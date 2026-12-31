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

  it('passes when every criterion has a test and every test cites a criterion', () => {
    const run = check("it('AC-1: first', () => {})\nit('AC-2: second', () => {})\n")

    expect(run.status).toBe(0)
    expect(run.output).toContain('2/2 criteria covered')
  })

  it('fails and names a criterion that has no test', () => {
    const run = check("it('AC-1: first', () => {})\n")

    expect(run.status).toBe(1)
    expect(run.output).toContain('AC-2 (the second behaviour) has no test')
  })

  it('fails and names a test that cites an id the spec does not define', () => {
    const run = check("it('AC-1: first', () => {})\nit('AC-2: second', () => {})\nit('AC-7: stray', () => {})\n")

    expect(run.status).toBe(1)
    expect(run.output).toContain('cites AC-7, which specs/001-demo.md does not define')
  })

  it('does not count a skipped test, a todo or a commented-out test', () => {
    const run = check("it.skip('AC-1: first', () => {})\n// it('AC-2: second', () => {})\n")

    expect(run.status).toBe(1)
    expect(run.output).toContain('AC-1 is skipped or marked todo')
    expect(run.output).toContain('AC-2 (the second behaviour) has no test')
  })

  it('fails on an `only` that would stop the other tests from running', () => {
    const run = check("it.only('AC-1: first', () => {})\nit('AC-2: second', () => {})\n")

    expect(run.status).toBe(1)
    expect(run.output).toContain('`only` on "AC-1: first"')
  })

  it('fails when a spec has no acceptance test file at all', () => {
    const run = check(undefined)

    expect(run.status).toBe(1)
    expect(run.output).toContain('has no acceptance test file. Expected tests/acceptance/demo.spec.ts')
  })

  it('cannot run without a specs directory', () => {
    const run = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' })

    expect(run.status).toBe(2)
    expect(run.stderr).toContain('There is no specs/ directory')
  })
})

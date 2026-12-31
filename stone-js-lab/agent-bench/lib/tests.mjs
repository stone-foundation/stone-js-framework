import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { listFiles, overlay } from './fsutil.mjs'
import { run, stripAnsi } from './shell.mjs'

/** The time limit of one run of the project's tests. */
export const TEST_TIMEOUT_MS = 5 * 60 * 1000

/**
 * Read the counts out of a Vitest run.
 *
 * Vitest prints a `Tests` line such as `Tests  1 failed | 2 passed (3)`. A suite that cannot even be
 * loaded prints none, which is why the three counts are zero in that case and `suiteErrors` says so.
 *
 * @param {string} output - The output of the run.
 * @returns {{ testsPassed: number, testsFailed: number, testsTotal: number, suiteErrors: number }} The counts.
 */
export function parseVitestSummary (output) {
  const plain = stripAnsi(output)
  const tests = /^\s*Tests\s+(.*?)\s*\((\d+)\)\s*$/m.exec(plain)
  const count = (label) => Number(new RegExp(`(\\d+) ${label}`).exec(tests?.[1] ?? '')?.[1] ?? 0)
  const files = /^\s*Test Files\s+(.*?)\s*\(\d+\)\s*$/m.exec(plain)
  return {
    testsPassed: count('passed'),
    testsFailed: count('failed'),
    testsTotal: Number(tests?.[2] ?? 0),
    suiteErrors: Number(/(\d+) failed/.exec(files?.[1] ?? '')?.[1] ?? 0)
  }
}

/**
 * Run the project's own test command and read the result.
 *
 * @param {string} projectDir - The project.
 * @param {string} logFile - Where to write the output.
 * @param {string} [command] - The command, `npm test` unless the task says otherwise.
 * @returns {Promise<{ pass: boolean, exitCode: number|null, timedOut: boolean, testsPassed: number, testsFailed: number, testsTotal: number, suiteErrors: number, output: string }>} The outcome.
 */
export async function runProjectTests (projectDir, logFile, command = 'npm test') {
  const outcome = await run(command, { cwd: projectDir, timeoutMs: TEST_TIMEOUT_MS, logFile })
  const counts = parseVitestSummary(outcome.output)
  return {
    // The verdict is the project's own exit code, and at least one test must have run and none failed.
    pass: outcome.code === 0 && !outcome.timedOut && counts.testsPassed > 0 && counts.testsFailed === 0,
    exitCode: outcome.code,
    timedOut: outcome.timedOut,
    ...counts,
    output: outcome.output
  }
}

/** Where the hidden acceptance tests are copied, so nothing the assistant writes can collide with them. */
export const ACCEPTANCE_TESTS_DIR = 'tests/__acceptance__'

/**
 * Run the hidden acceptance tests on a project, with the project's own runner.
 *
 * The acceptance files are copied in, the project's whole suite runs (what the assistant wrote and the
 * hidden tests together, exactly what `npm test` would run), and the files are removed again. A task
 * that ships `acceptance/mutants/<name>/` also gets a second question: do the assistant's own tests
 * notice when the application is deliberately broken? The mutants are applied one at a time, to the
 * application, with the hidden tests taken out, and a mutant is killed when the suite then fails.
 *
 * @param {object} task - The task, from `loadTask`.
 * @param {string} projectDir - The project.
 * @param {string} logDir - Where to write the logs.
 * @returns {Promise<{ pass: boolean, baselinePass: boolean, exitCode: number|null, timedOut: boolean, testsPassed: number, testsFailed: number, testsTotal: number, suiteErrors: number, mutants: null | { killed: number, total: number, survived: string[] }, output: string }>} The outcome.
 */
export async function runAcceptance (task, projectDir, logDir) {
  mkdirSync(logDir, { recursive: true })
  const written = overlay(task.acceptanceDir, projectDir, (rel) => rel === 'mutants' || rel.startsWith('mutants/'))
  const result = await runProjectTests(projectDir, join(logDir, 'acceptance.log'), task.meta.testCommand)

  let mutants = null
  if (task.mutants.length > 0) {
    // The hidden tests would fail a mutant by themselves; only what the assistant wrote may answer.
    for (const file of written) rmSync(join(projectDir, file), { force: true })
    mutants = { killed: 0, total: task.mutants.length, survived: [] }
    if (result.pass) {
      for (const name of task.mutants) {
        const mutantDir = join(task.acceptanceDir, 'mutants', name)
        const files = listFiles(mutantDir)
        const originals = new Map(files.map((file) => [file, existsSync(join(projectDir, file)) ? readFileSync(join(projectDir, file)) : null]))
        overlay(mutantDir, projectDir)
        const outcome = await runProjectTests(projectDir, join(logDir, `mutant-${name}.log`), task.meta.testCommand)
        for (const [file, content] of originals) {
          if (content === null) rmSync(join(projectDir, file), { force: true })
          else writeFileSync(join(projectDir, file), content)
        }
        if (outcome.testsFailed > 0) mutants.killed += 1
        else mutants.survived.push(name)
      }
    } else {
      mutants.survived.push(...task.mutants)
    }
  }

  for (const file of written) rmSync(join(projectDir, file), { force: true })
  rmSync(join(projectDir, ACCEPTANCE_TESTS_DIR), { recursive: true, force: true })

  const killedAll = mutants === null || mutants.killed === mutants.total
  return { ...result, baselinePass: result.pass, pass: result.pass && killedAll, mutants }
}

/**
 * Check that every mutant of a task is a real change: the task's own hidden tests must notice each one.
 *
 * A mutant that no test can tell from the original (an equivalent mutant) would make the task
 * unsolvable, and would not say so. Run on a project holding the reference solution.
 *
 * @param {object} task - The task, from `loadTask`.
 * @param {string} projectDir - The project, with the solution applied.
 * @param {string} logDir - Where to write the logs.
 * @returns {Promise<string[]>} The mutants the hidden tests did not notice.
 */
export async function undetectedMutants (task, projectDir, logDir) {
  mkdirSync(logDir, { recursive: true })
  const written = overlay(task.acceptanceDir, projectDir, (rel) => rel === 'mutants' || rel.startsWith('mutants/'))
  const undetected = []
  for (const name of task.mutants) {
    const mutantDir = join(task.acceptanceDir, 'mutants', name)
    const files = listFiles(mutantDir)
    const originals = new Map(files.map((file) => [file, existsSync(join(projectDir, file)) ? readFileSync(join(projectDir, file)) : null]))
    overlay(mutantDir, projectDir)
    const outcome = await runProjectTests(projectDir, join(logDir, `detect-${name}.log`), task.meta.testCommand)
    for (const [file, content] of originals) {
      if (content === null) rmSync(join(projectDir, file), { force: true })
      else writeFileSync(join(projectDir, file), content)
    }
    if (outcome.testsFailed === 0) undetected.push(name)
  }
  for (const file of written) rmSync(join(projectDir, file), { force: true })
  rmSync(join(projectDir, ACCEPTANCE_TESTS_DIR), { recursive: true, force: true })
  return undetected
}

#!/usr/bin/env node
// Prove the tasks themselves, without any assistant.
//
//   node validate.mjs [--task <id|all>] [--stone-version <v>] [--keep]
//
// A task is valid when its hidden tests FAIL on the starting state (so an assistant that does nothing
// scores nothing, and for the right reason: tests failed, not "could not start"), and PASS, every time,
// once the reference solution is applied (so the task can be done, with the packages the registry
// serves, and the tests do not flake). This is the part of the bench that must be run and read before
// any score means anything.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { overlay, listFiles } from './lib/fsutil.mjs'
import { prepareProject } from './lib/project.mjs'
import { killActive } from './lib/shell.mjs'
import { BENCH_DIR, listTaskIds, loadTask, resolveTaskId } from './lib/tasks.mjs'
import { runAcceptance, undetectedMutants } from './lib/tests.mjs'

const { values } = parseArgs({
  options: {
    task: { type: 'string', default: 'all' },
    'stone-version': { type: 'string' },
    stability: { type: 'string', default: '2' },
    keep: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false }
  }
})

if (values.help) {
  console.log('Usage: node validate.mjs [--task <id|all>] [--stone-version <v>] [--stability <runs>] [--keep]')
  process.exit(0)
}

const stability = Number.parseInt(values.stability, 10)
let taskIds
try {
  taskIds = values.task === 'all' ? listTaskIds() : values.task.split(',').map((spec) => resolveTaskId(spec.trim()))
} catch (error) {
  console.error(error.message)
  process.exit(2)
}
const logRoot = join(BENCH_DIR, 'runs', `validate-${new Date().toISOString().replaceAll(/[:.]/g, '-')}`)

process.on('SIGINT', () => { killActive(); process.exit(130) })
process.on('SIGTERM', () => { killActive(); process.exit(143) })

/** An em dash or an en dash: the house style bans both, in any text. */
const DASH = /[\u2013\u2014]/

/**
 * The checks that need no install: the text of the task and the shape of its folders.
 *
 * @param {object} task - The task.
 * @returns {string[]} The problems found.
 */
function staticProblems (task) {
  const problems = []
  const lines = task.prompt.split('\n').filter((line) => line.trim() !== '')
  if (lines.length < 3 || lines.length > 8) problems.push(`task.md has ${String(lines.length)} lines, it must have 3 to 8`)
  if (/acceptance|solution|hidden/i.test(task.prompt)) problems.push('task.md mentions the acceptance tests or the solution')
  for (const [name, text] of Object.entries({ 'task.md': task.prompt, 'task.json': JSON.stringify(task.meta) })) {
    if (DASH.test(text)) problems.push(`${name} contains an em dash or an en dash`)
  }
  for (const key of ['title', 'paradigm', 'base']) {
    if (typeof task.meta[key] !== 'string') problems.push(`task.json has no "${key}"`)
  }
  if (!existsSync(join(task.startDir, 'package.json'))) problems.push('start/ has no package.json')
  if (listFiles(task.solutionDir).length === 0) problems.push('solution/ is empty')
  const acceptanceFiles = listFiles(task.acceptanceDir, (rel) => rel.startsWith('mutants'))
  if (acceptanceFiles.length === 0) problems.push('acceptance/ is empty')
  // Anything else could overwrite a file the assistant wrote, and be removed with it.
  for (const file of acceptanceFiles.filter((name) => !name.startsWith('tests/__acceptance__/'))) {
    problems.push(`acceptance/${file} is outside tests/__acceptance__/`)
  }
  if (listFiles(task.solutionDir).some((file) => file.includes('__acceptance__'))) problems.push('solution/ holds acceptance files')

  if (existsSync(join(task.startDir, 'package.json'))) {
    const manifest = JSON.parse(readFileSync(join(task.startDir, 'package.json'), 'utf8'))
    if (manifest.scripts?.test === undefined) problems.push('start/package.json has no "test" script')
    const ranges = new Set(Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })
      .filter(([name]) => name.startsWith('@stone-js/')).map(([, range]) => range))
    if (ranges.size > 1) problems.push(`the @stone-js/* ranges of start/package.json differ: ${[...ranges].join(', ')}`)
  }
  for (const file of listFiles(task.dir)) {
    if (/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/.test(file)) problems.push(`${file}: no lockfile belongs in a task`)
  }
  return problems
}

/**
 * Validate one task.
 *
 * @param {string} taskId - The task.
 * @returns {Promise<object>} The verdict.
 */
async function validateTask (taskId) {
  const task = loadTask(taskId)
  const logDir = join(logRoot, task.id)
  const workDir = mkdtempSync(join(tmpdir(), 'stone-agent-bench-validate-'))
  mkdirSync(logDir, { recursive: true })
  const verdict = { task: task.id, base: task.meta.base, problems: staticProblems(task), start: null, solution: null, stable: null }

  try {
    const project = await prepareProject(task, workDir, { stoneVersion: values['stone-version'] })
    verdict.stoneVersion = project.stoneVersion

    // The starting state, untouched: what an assistant that changes nothing would hand in.
    verdict.start = await runAcceptance(task, project.dir, join(logDir, 'start'))

    // With the reference solution: the same call a fake assistant makes.
    overlay(task.solutionDir, project.dir)
    const runs = []
    for (let index = 0; index < stability; index++) {
      runs.push(await runAcceptance(task, project.dir, join(logDir, `solution-${String(index + 1)}`)))
    }
    verdict.solution = runs[0]
    verdict.stable = runs.every((run) => run.pass)
    if (task.mutants.length > 0) {
      for (const name of await undetectedMutants(task, project.dir, join(logDir, 'mutants'))) {
        verdict.problems.push(`the mutant "${name}" changes nothing the hidden tests can see`)
      }
    }

    if (verdict.start.pass) verdict.problems.push('the acceptance tests PASS on the starting state: the task is already done')
    // Fail for the right reason: a test that failed, not a project that could not even boot a suite.
    if (!verdict.start.pass && task.mutants.length === 0 && verdict.start.testsFailed === 0) {
      verdict.problems.push('the acceptance tests fail on the starting state without any test failing (the suite could not run)')
    }
    if (!verdict.start.pass && task.mutants.length > 0 && !verdict.start.baselinePass) {
      verdict.problems.push('the baseline tests of a mutant task fail on the starting state: only the mutants should survive')
    }
    if (!verdict.solution.pass) verdict.problems.push('the acceptance tests FAIL with the reference solution applied')
    else if (!verdict.stable) verdict.problems.push(`the acceptance tests are not stable: not every one of ${String(stability)} runs passed`)
    return verdict
  } catch (error) {
    verdict.problems.push(`could not run: ${error.message}`)
    return verdict
  } finally {
    if (!values.keep) rmSync(workDir, { recursive: true, force: true })
    else console.log(`[${task.id}] project kept in ${workDir}`)
  }
}

/**
 * How a run of the acceptance tests reads in the table.
 *
 * @param {object|null} run - The outcome.
 * @returns {string} The text.
 */
function describe (run) {
  if (run === null) return '-'
  const verdict = run.pass ? 'PASS' : 'FAIL'
  const tests = `${String(run.testsPassed)} of ${String(run.testsTotal)} tests pass`
  const mutants = run.mutants === null ? '' : `, mutants killed ${String(run.mutants.killed)}/${String(run.mutants.total)}`
  return `${verdict} (${tests}${mutants})`
}

const verdicts = []
for (const taskId of taskIds) {
  console.log(`[${taskId}] validating...`)
  verdicts.push(await validateTask(taskId))
}

const width = Math.max(...verdicts.map((v) => v.task.length), 4)
const col = 50
console.log(`\n${'task'.padEnd(width)}  ${'start (no change): must FAIL'.padEnd(col)}${'solution applied: must PASS'.padEnd(col)}verdict`)
console.log('-'.repeat(width + 2 + col * 2 + 8))
for (const v of verdicts) {
  console.log(`${v.task.padEnd(width)}  ${describe(v.start).padEnd(col)}${describe(v.solution).padEnd(col)}${v.problems.length === 0 ? 'valid' : 'INVALID'}`)
}
const invalid = verdicts.filter((v) => v.problems.length > 0)
for (const v of invalid) for (const problem of v.problems) console.log(`  ${v.task}: ${problem}`)
console.log(`\n${String(verdicts.length - invalid.length)}/${String(verdicts.length)} tasks valid. Stone.js ${[...new Set(verdicts.map((v) => v.stoneVersion).filter(Boolean))].join(', ') || '?'}. Logs: ${logRoot}`)
process.exit(invalid.length === 0 ? 0 : 1)

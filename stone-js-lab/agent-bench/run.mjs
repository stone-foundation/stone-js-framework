#!/usr/bin/env node
// Run one task with one assistant, with or without the Stone.js skills, and append the result.
//
//   node run.mjs --task 01-hello --arm with --agent "<command template>"
//
// See README.md for what the placeholders are and how to read the output.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { runAgent } from './lib/agent.mjs'
import { commitBaseline, prepareProject, writePatch } from './lib/project.mjs'
import { provisionWithArm } from './lib/provision.mjs'
import { killActive } from './lib/shell.mjs'
import { BENCH_DIR, listTaskIds, loadTask, resolveTaskId } from './lib/tasks.mjs'
import { runAcceptance } from './lib/tests.mjs'

const USAGE = `Usage: node run.mjs --task <id|all> --arm <with|without|both> --agent "<command template>" [options]

  --task <id>           a task id, its name or its number; several separated by commas; "all"
  --arm <arm>           with: skills and context installed. without: nothing. both: one run of each
  --agent <template>    the assistant command. {prompt} {promptFile} {cwd} {bench} {task} {arm} are filled in
  --repeat <n>          runs per task and arm (default 1). With --arm both the order alternates
  --timeout <seconds>   time limit of the assistant (default 900)
  --stone-version <v>   pin every @stone-js/* dependency to this version (default: the start state's range)
  --results <file>      where to append result lines (default results.jsonl next to this script)
  --keep                keep the project directory of each run, and print where it is

  with-arm options:
  --skills <dir>        install the skills of this directory (default: those of this checkout)
  --skills-dir <path>   where the assistant looks for skills, in the project (default .claude/skills)
  --context-file <file> install this file as AGENTS.md and CLAUDE.md
  --mcp-dev <spec>      what to install as @stone-js/mcp-dev (default: the registry, same version)
`

const { values } = parseArgs({
  options: {
    task: { type: 'string' },
    arm: { type: 'string' },
    agent: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    timeout: { type: 'string', default: '900' },
    'stone-version': { type: 'string' },
    results: { type: 'string', default: join(BENCH_DIR, 'results.jsonl') },
    keep: { type: 'boolean', default: false },
    skills: { type: 'string' },
    'skills-dir': { type: 'string' },
    'context-file': { type: 'string' },
    'mcp-dev': { type: 'string' },
    help: { type: 'boolean', default: false }
  }
})

if (values.help || values.task === undefined || values.arm === undefined || values.agent === undefined) {
  console.error(USAGE)
  process.exit(values.help ? 0 : 2)
}
if (!['with', 'without', 'both'].includes(values.arm)) {
  console.error(`--arm must be with, without or both, not "${values.arm}".\n\n${USAGE}`)
  process.exit(2)
}

const repeat = Number.parseInt(values.repeat, 10)
const timeoutMs = Number.parseFloat(values.timeout) * 1000
if (!Number.isInteger(repeat) || repeat < 1 || !(timeoutMs > 0)) {
  console.error(`--repeat must be a whole number of at least 1 and --timeout a positive number of seconds.\n\n${USAGE}`)
  process.exit(2)
}

let taskIds
try {
  taskIds = values.task === 'all' ? listTaskIds() : values.task.split(',').map((spec) => resolveTaskId(spec.trim()))
} catch (error) {
  console.error(error.message)
  process.exit(2)
}

/** The arms of the nth repetition: with both, the order alternates so that neither arm always goes first. */
const armsOf = (repetition) => (values.arm === 'both' ? (repetition % 2 === 0 ? ['with', 'without'] : ['without', 'with']) : [values.arm])

process.on('SIGINT', () => { killActive(); process.exit(130) })
process.on('SIGTERM', () => { killActive(); process.exit(143) })

/**
 * One run: a fresh project, the assistant, the hidden tests, one line of results.
 *
 * @param {string} taskId - The task.
 * @param {'with'|'without'} arm - The arm.
 * @returns {Promise<object>} The result line.
 */
async function runOnce (taskId, arm) {
  const task = loadTask(taskId)
  const startedAt = new Date()
  const runId = `${startedAt.toISOString().replaceAll(/[:.]/g, '-')}-${task.id}-${arm}`
  const runDir = join(BENCH_DIR, 'runs', runId)
  const workDir = mkdtempSync(join(tmpdir(), 'stone-agent-bench-'))
  mkdirSync(runDir, { recursive: true })

  try {
    console.log(`[${task.id}] ${arm}: installing from the registry...`)
    const project = await prepareProject(task, workDir, { stoneVersion: values['stone-version'] })
    if (project.stoneVersion === null) throw new Error('@stone-js/core was not installed: the start state does not depend on it.')

    let provision = null
    if (arm === 'with') {
      console.log(`[${task.id}] ${arm}: installing the skills and the context...`)
      provision = await provisionWithArm(project.dir, runDir, {
        skills: values.skills,
        skillsDir: values['skills-dir'],
        contextFile: values['context-file'],
        mcpDev: values['mcp-dev'],
        stoneVersion: values['stone-version']
      })
    }

    const hasBaseline = await commitBaseline(project.dir)

    console.log(`[${task.id}] ${arm}: running the assistant (limit ${String(timeoutMs / 1000)}s)...`)
    const agent = await runAgent({ template: values.agent, prompt: task.prompt, cwd: project.dir, task: task.id, arm, runDir, timeoutMs })
    const patched = hasBaseline && await writePatch(project.dir, join(runDir, 'changes.patch'))

    console.log(`[${task.id}] ${arm}: running the hidden tests...`)
    const acceptance = await runAcceptance(task, project.dir, runDir)

    const result = {
      v: 1,
      task: task.id,
      arm,
      pass: acceptance.pass,
      durationMs: agent.durationMs,
      testsPassed: acceptance.testsPassed,
      testsTotal: acceptance.testsTotal,
      mutantsKilled: acceptance.mutants?.killed ?? null,
      mutantsTotal: acceptance.mutants?.total ?? null,
      agent: values.agent,
      agentExitCode: agent.code,
      agentTimedOut: agent.timedOut,
      stoneVersion: project.stoneVersion,
      node: process.version,
      provision,
      date: startedAt.toISOString(),
      runId
    }
    mkdirSync(dirname(values.results), { recursive: true })
    appendFileSync(values.results, `${JSON.stringify(result)}\n`)

    const mutants = result.mutantsTotal === null ? '' : `, mutants killed ${String(result.mutantsKilled)}/${String(result.mutantsTotal)}`
    console.log(`[${task.id}] ${arm}: ${result.pass ? 'PASS' : 'FAIL'} (${String(result.testsPassed)} of ${String(result.testsTotal)} tests pass${mutants}, assistant ${String(Math.round(result.durationMs / 1000))}s${agent.timedOut ? ', TIMED OUT' : ''}${patched ? '' : ', no patch'}) logs: ${runDir}`)
    if (values.keep) console.log(`[${task.id}] ${arm}: project kept in ${project.dir}`)
    return result
  } finally {
    if (!values.keep) rmSync(workDir, { recursive: true, force: true })
  }
}

let failedToRun = 0
for (let repetition = 0; repetition < repeat; repetition++) {
  for (const taskId of taskIds) {
    for (const arm of armsOf(repetition)) {
      try {
        await runOnce(taskId, arm)
      } catch (error) {
        // An install or a setup that failed says nothing about the assistant, so it is never a result.
        failedToRun += 1
        console.error(`[${taskId}] ${arm}: NOT RECORDED, the run could not be set up: ${error.message}`)
      }
    }
  }
}
if (failedToRun > 0) process.exit(2)

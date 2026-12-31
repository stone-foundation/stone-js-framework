#!/usr/bin/env node
// Print the results of the runs as a table: pass rate and median assistant time, per task and overall,
// for each arm, with the number of runs (N) in every cell.
//
//   node score.mjs [--results results.jsonl] [--json] [--ignore-agent-errors] [--agent <text>]
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { BENCH_DIR } from './lib/tasks.mjs'
import { groupResults, readResults, summarise } from './lib/results.mjs'

const { values } = parseArgs({
  options: {
    results: { type: 'string', default: join(BENCH_DIR, 'results.jsonl') },
    json: { type: 'boolean', default: false },
    'ignore-agent-errors': { type: 'boolean', default: false },
    agent: { type: 'string' },
    help: { type: 'boolean', default: false }
  }
})

if (values.help) {
  console.log('Usage: node score.mjs [--results <file>] [--json] [--ignore-agent-errors] [--agent <text>]')
  process.exit(0)
}

/** A run whose assistant crashed or ran out of time says little about the assistant's code. */
const hadAgentError = (run) => run.agentTimedOut === true || run.agentExitCode !== 0

let results = readResults(values.results)
if (values.agent !== undefined) results = results.filter((run) => run.agent.includes(values.agent))
const withErrors = results.filter(hadAgentError).length
if (values['ignore-agent-errors']) results = results.filter((run) => !hadAgentError(run))

if (results.length === 0) {
  console.error(`No results in ${values.results}. Run run.mjs first.`)
  process.exit(1)
}

/**
 * Format a duration as `41s` or `2m05s`.
 *
 * @param {number|null} ms - The duration.
 * @returns {string} The text.
 */
const formatDuration = (ms) => {
  if (ms === null) return '-'
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${String(seconds)}s` : `${String(Math.floor(seconds / 60))}m${String(seconds % 60).padStart(2, '0')}s`
}

/**
 * Format a cell: `3/5 60% 41s`, passes over runs (N), rate, median assistant time.
 *
 * @param {{ n: number, passed: number, rate: number|null, medianDurationMs: number|null }} summary - The cell.
 * @returns {string} The text.
 */
const formatCell = (summary) => summary.n === 0
  ? '-'
  : `${String(summary.passed)}/${String(summary.n)}  ${String(Math.round(summary.rate * 100)).padStart(3)}%  ${formatDuration(summary.medianDurationMs)}`

const tables = groupResults(results).map((table) => {
  const taskIds = [...new Set([...table.withRuns, ...table.withoutRuns].map((run) => run.task))].sort()
  const rows = taskIds.map((task) => ({
    task,
    with: summarise(table.withRuns.filter((run) => run.task === task)),
    without: summarise(table.withoutRuns.filter((run) => run.task === task))
  }))
  // Overall: only tasks run in both arms, so a task attempted in one arm alone cannot tilt the comparison.
  const both = rows.filter((row) => row.with.n > 0 && row.without.n > 0).map((row) => row.task)
  const overall = {
    task: `overall (${String(both.length)} task${both.length === 1 ? '' : 's'} in both arms)`,
    with: summarise(table.withRuns.filter((run) => both.includes(run.task))),
    without: summarise(table.withoutRuns.filter((run) => both.includes(run.task)))
  }
  return { ...table, rows, overall }
})

if (values.json) {
  console.log(JSON.stringify(tables.map(({ agent, stoneVersion, withKey, rows, overall }) => ({ agent, stoneVersion, withKey, rows, overall })), null, 2))
  process.exit(0)
}

for (const table of tables) {
  const width = Math.max(...[...table.rows, table.overall].map((row) => row.task.length), 4)
  const cell = 22
  console.log(`\nAssistant command : ${table.agent}`)
  console.log(`Stone.js          : ${table.stoneVersion}`)
  console.log(`with arm          : ${table.withKey ?? '(no run)'}`)
  console.log(`\n${'task'.padEnd(width)}  ${'with'.padEnd(cell)}${'without'.padEnd(cell)}`)
  console.log(`${'-'.repeat(width)}  ${'-'.repeat(cell - 2)}  ${'-'.repeat(cell - 2)}`)
  for (const row of table.rows) console.log(`${row.task.padEnd(width)}  ${formatCell(row.with).padEnd(cell)}${formatCell(row.without).padEnd(cell)}`)
  console.log(`${'-'.repeat(width)}  ${'-'.repeat(cell - 2)}  ${'-'.repeat(cell - 2)}`)
  console.log(`${table.overall.task.padEnd(width)}  ${formatCell(table.overall.with).padEnd(cell)}${formatCell(table.overall.without).padEnd(cell)}`)
}

console.log('\nA cell reads "passes/runs  rate  median assistant time". The number of runs is the N of the cell.')
console.log('With small N a difference between two cells is within the noise: read the runs, not the rate.')
if (withErrors > 0 && !values['ignore-agent-errors']) {
  console.log(`${String(withErrors)} run(s) ended with the assistant crashing or timing out. Add --ignore-agent-errors to leave them out.`)
}

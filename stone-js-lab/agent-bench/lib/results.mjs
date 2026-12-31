import { existsSync, readFileSync } from 'node:fs'

/**
 * Read the result lines of a `results.jsonl`.
 *
 * @param {string} file - The file.
 * @returns {object[]} The results, in file order. A line that is not JSON is skipped and reported on stderr.
 */
export function readResults (file) {
  if (!existsSync(file)) return []
  const results = []
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (line.trim() === '') return
    try {
      results.push(JSON.parse(line))
    } catch {
      console.error(`${file}:${String(index + 1)}: not valid JSON, skipped.`)
    }
  })
  return results
}

/**
 * The median of some numbers.
 *
 * @param {number[]} values - The numbers.
 * @returns {number|null} The median, `null` when there are none.
 */
export function median (values) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Summarise the runs of one cell: one task, or all tasks, in one arm.
 *
 * @param {object[]} runs - The results.
 * @returns {{ n: number, passed: number, rate: number|null, medianDurationMs: number|null }} The summary.
 */
export function summarise (runs) {
  const passed = runs.filter((run) => run.pass === true).length
  return {
    n: runs.length,
    passed,
    rate: runs.length === 0 ? null : passed / runs.length,
    medianDurationMs: median(runs.map((run) => run.durationMs))
  }
}

/**
 * What distinguishes one setup of the `with` arm from another, so runs made with different skills are
 * never averaged together.
 *
 * @param {object} run - A result.
 * @returns {string} A key, `none` for the `without` arm.
 */
export function provisionKey (run) {
  const provision = run.provision
  if (provision === null || provision === undefined) return 'none'
  const skills = `${provision.skillsSource}:${provision.skills.length} skills:${provision.skillsHash ?? '-'}`
  const context = provision.contextFiles.length === 0 ? 'no context file' : `context:${provision.contextHash}`
  return `${skills}, ${context}, mcp-dev ${provision.mcpDev ?? '-'}`
}

/**
 * Split results into the tables that may be read side by side: same assistant command, same Stone.js
 * version. Within one, each distinct setup of the `with` arm gets its own table, next to the `without`
 * runs of the same assistant and version.
 *
 * @param {object[]} results - The results.
 * @returns {{ agent: string, stoneVersion: string, withKey: string|null, withRuns: object[], withoutRuns: object[] }[]} The tables.
 */
export function groupResults (results) {
  const groups = new Map()
  for (const run of results) {
    const key = JSON.stringify([run.agent, run.stoneVersion])
    if (!groups.has(key)) groups.set(key, { agent: run.agent, stoneVersion: run.stoneVersion, without: [], withBy: new Map() })
    const group = groups.get(key)
    if (run.arm === 'without') group.without.push(run)
    else {
      const withKey = provisionKey(run)
      group.withBy.set(withKey, [...(group.withBy.get(withKey) ?? []), run])
    }
  }
  const tables = []
  for (const group of groups.values()) {
    if (group.withBy.size === 0) tables.push({ agent: group.agent, stoneVersion: group.stoneVersion, withKey: null, withRuns: [], withoutRuns: group.without })
    for (const [withKey, withRuns] of group.withBy) tables.push({ agent: group.agent, stoneVersion: group.stoneVersion, withKey, withRuns, withoutRuns: group.without })
  }
  return tables
}

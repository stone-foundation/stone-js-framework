import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The folder holding `run.mjs`, `score.mjs` and `validate.mjs`. */
export const BENCH_DIR = fileURLToPath(new URL('..', import.meta.url))

/** The folder holding one directory per task. */
export const TASKS_DIR = join(BENCH_DIR, 'tasks')

/**
 * Every task id, in order.
 *
 * @returns {string[]} The directory names under `tasks/`.
 */
export function listTaskIds () {
  return readdirSync(TASKS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/**
 * Find a task id from what a person typed: the full id (`02-validated-route`), its name
 * (`validated-route`) or its number (`2`).
 *
 * @param {string} spec - What was typed.
 * @returns {string} The task id.
 * @throws {Error} When nothing, or more than one task, matches.
 */
export function resolveTaskId (spec) {
  const ids = listTaskIds()
  const wanted = String(spec)
  const matches = ids.filter((id) => id === wanted || id.replace(/^\d+-/, '') === wanted || Number(id.split('-')[0]) === Number(wanted))
  if (matches.length !== 1) {
    throw new Error(`Unknown task "${wanted}". Tasks: ${ids.join(', ')}`)
  }
  return matches[0]
}

/**
 * Load a task.
 *
 * @param {string} id - The task id.
 * @returns {{ id: string, dir: string, prompt: string, meta: Record<string, any>, startDir: string, acceptanceDir: string, solutionDir: string, mutants: string[] }} The task.
 */
export function loadTask (id) {
  const dir = join(TASKS_DIR, id)
  const read = (name) => readFileSync(join(dir, name), 'utf8')
  const mutantsDir = join(dir, 'acceptance', 'mutants')
  return {
    id,
    dir,
    prompt: read('task.md'),
    meta: JSON.parse(read('task.json')),
    startDir: join(dir, 'start'),
    acceptanceDir: join(dir, 'acceptance'),
    solutionDir: join(dir, 'solution'),
    mutants: existsSync(mutantsDir) ? readdirSync(mutantsDir).sort() : []
  }
}

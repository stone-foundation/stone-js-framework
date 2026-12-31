#!/usr/bin/env node
// A fake assistant: it "solves" a task by copying the reference solution over the project.
//
// It exists to prove the harness end to end without paying for a real assistant: if the harness is
// right, the fake passes every task, and `--agent true` (which changes nothing) fails every task.
// It is the only code that reads `solution/`, and a real assistant is never told where that is.
import { parseArgs } from 'node:util'
import { loadTask, resolveTaskId } from '../lib/tasks.mjs'
import { overlay } from '../lib/fsutil.mjs'

const { values } = parseArgs({ options: { task: { type: 'string' }, cwd: { type: 'string' } } })
if (values.task === undefined || values.cwd === undefined) {
  console.error('Usage: apply-solution.mjs --task <id> --cwd <project>')
  process.exit(2)
}

const task = loadTask(resolveTaskId(values.task))
const written = overlay(task.solutionDir, values.cwd)
console.log(`Applied the reference solution of ${task.id}: ${written.length} file(s).`)

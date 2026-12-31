import { writeNote } from './fsutil.mjs'
import { quote, run } from './shell.mjs'
import { BENCH_DIR } from './tasks.mjs'

/**
 * Fill an agent command template.
 *
 * Placeholders: `{prompt}` the text of the task, quoted for the shell; `{promptFile}` a file holding
 * that text, for an assistant that reads a file or its standard input; `{cwd}` the project directory;
 * `{bench}` the directory of this bench, to reach a script of `agents/`; `{task}` and `{arm}` for a script
 * that needs them. Each placeholder may appear any number of times.
 * A value is quoted once, so a prompt holding quotes or `$(...)` reaches the assistant unchanged.
 *
 * @param {string} template - The template.
 * @param {{ prompt: string, promptFile: string, cwd: string, task: string, arm: string }} values - The values.
 * @returns {string} The command line.
 */
export function fillTemplate (template, values) {
  const replacements = {
    '{prompt}': quote(values.prompt),
    '{promptFile}': quote(values.promptFile),
    '{cwd}': quote(values.cwd),
    '{bench}': quote(BENCH_DIR.replace(/\/$/, '')),
    '{task}': quote(values.task),
    '{arm}': quote(values.arm)
  }
  return Object.entries(replacements).reduce((command, [placeholder, value]) => command.replaceAll(placeholder, value), template)
}

/**
 * Run the assistant on a project.
 *
 * The assistant starts in the project directory with the task text and nothing else: no path to the
 * task folder, so the hidden tests and the reference solution are not on offer.
 *
 * @param {object} options - The options.
 * @param {string} options.template - The agent command template.
 * @param {string} options.prompt - The text of the task.
 * @param {string} options.cwd - The project directory.
 * @param {string} options.task - The task id.
 * @param {string} options.arm - `with` or `without`.
 * @param {string} options.runDir - Where to write the prompt and the log.
 * @param {number} options.timeoutMs - The time limit.
 * @returns {Promise<{ command: string, code: number|null, timedOut: boolean, durationMs: number }>} The outcome.
 */
export async function runAgent ({ template, prompt, cwd, task, arm, runDir, timeoutMs }) {
  const promptFile = writeNote(runDir, 'prompt.txt', prompt)
  const command = fillTemplate(template, { prompt, promptFile, cwd, task, arm })
  const outcome = await run(command, { cwd, timeoutMs, logFile: `${runDir}/agent.log` })
  return { command, code: outcome.code, timedOut: outcome.timedOut, durationMs: outcome.durationMs }
}

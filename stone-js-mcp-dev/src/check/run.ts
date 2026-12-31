import { check } from './checker'
import { readProject } from './project'
import { McpDevError } from '../errors/McpDevError'
import type { CheckSnapshot } from './declarations'
import { buildReport, exitCodeOf, failedReport, formatReport } from './report'
import type { CheckExitCode } from './report'

/** What {@link runCheck} needs. */
export interface RunCheckOptions {
  /** The project root. */
  cwd: string
  /** Print the JSON document instead of the text. */
  json: boolean
  /** Count warnings as errors. */
  strict: boolean
  /** Assemble the application and hand back what came out of it. Throws when that cannot be done. */
  boot: () => Promise<CheckSnapshot>
}

/** What a check produced: the text to print on stdout, and the exit code to leave with. */
export interface RunCheckResult {
  /** The whole of stdout: the JSON document, or the text for a person. */
  output: string
  /** 0 passed, 1 found something that fails the check, 2 could not run. */
  code: CheckExitCode
}

/** What to do when nothing more specific is known. */
const DEFAULT_FIX = 'Run `stone check` again, and read what it printed on stderr.'

/**
 * Run a check from start to finish and say what to print and how to exit.
 *
 * It assembles the application through `boot`, reads the project, applies the rules and writes the
 * report. Nothing is printed here: the caller owns stdout, which for `--json` carries the document and
 * nothing else.
 *
 * @param options - Where, how to print, and how to assemble the application.
 * @returns The output and the exit code.
 */
export async function runCheck (options: RunCheckOptions): Promise<RunCheckResult> {
  try {
    const snapshot = await options.boot()
    const report = buildReport(check(snapshot, readProject(options.cwd)), { strict: options.strict, snapshot })

    return { output: options.json ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report), code: exitCodeOf(report) }
  } catch (error) {
    const reason = error instanceof McpDevError ? error : undefined
    const fix = (reason?.metadata as { fix?: unknown } | undefined)?.fix
    const report = failedReport(
      error instanceof Error ? error.message : String(error),
      typeof fix === 'string' ? fix : DEFAULT_FIX,
      options.strict
    )

    return { output: options.json ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report), code: 2 }
  }
}

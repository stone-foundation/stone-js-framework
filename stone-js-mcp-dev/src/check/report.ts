import { CHECK_SCHEMA_VERSION } from './declarations'
import type { CheckReport, CheckSnapshot, Finding, Severity } from './declarations'

/** What {@link buildReport} needs besides the findings. */
export interface BuildReportOptions {
  /** Count warnings as errors. */
  strict?: boolean
  /** What was checked, to name the application and to say whether the blueprint was whole. */
  snapshot?: CheckSnapshot
}

/**
 * The exit code of a check: 0 when it passed, 1 when it found an error (or a warning under `--strict`),
 * 2 when it could not run.
 */
export type CheckExitCode = 0 | 1 | 2

/** How many findings there are of one severity. */
const count = (findings: Finding[], severity: Severity): number => findings.filter((finding) => finding.severity === severity).length

/**
 * Put the findings of a check into the document `stone check --json` prints.
 *
 * @param findings - What `check` found.
 * @param options - Strict mode, and what was checked.
 * @returns The report.
 */
export function buildReport (findings: Finding[], options: BuildReportOptions = {}): CheckReport {
  const strict = options.strict === true
  const summary = { errors: count(findings, 'error'), warnings: count(findings, 'warning'), infos: count(findings, 'info') }
  const context = options.snapshot?.context

  return {
    schemaVersion: CHECK_SCHEMA_VERSION,
    ran: true,
    ok: summary.errors === 0 && (!strict || summary.warnings === 0),
    strict,
    summary,
    ...(context === undefined || (context.name === undefined && context.platform === undefined && context.env === undefined)
      ? {}
      : { app: { ...(context.name === undefined ? {} : { name: context.name }), ...(context.platform === undefined ? {} : { platform: context.platform }), ...(context.env === undefined ? {} : { env: context.env }) } }),
    ...(options.snapshot !== undefined && !options.snapshot.complete ? { partial: true } : {}),
    findings
  }
}

/**
 * The document for a check that could not run, so that a program reading the output is told why
 * instead of being handed nothing.
 *
 * @param message - What went wrong.
 * @param fix - What to do about it.
 * @param strict - Whether `--strict` was given.
 * @returns The report.
 */
export function failedReport (message: string, fix: string, strict: boolean = false): CheckReport {
  return {
    schemaVersion: CHECK_SCHEMA_VERSION,
    ran: false,
    ok: false,
    strict,
    summary: { errors: 0, warnings: 0, infos: 0 },
    findings: [],
    error: { code: 'STONE_CHECK_COULD_NOT_RUN', message, fix }
  }
}

/**
 * The exit code a report asks for.
 *
 * @param report - The report.
 * @returns 0 when it passed, 1 when it found something that fails the check, 2 when it could not run.
 */
export function exitCodeOf (report: CheckReport): CheckExitCode {
  if (!report.ran) { return 2 }
  return report.ok ? 0 : 1
}

/** The label each severity is printed with. */
const LABEL: Record<Severity, string> = { error: 'error', warning: 'warning', info: 'info' }

/** `1 error`, `2 warnings`, `0 infos`: a count with its noun. */
const noun = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`

/** ` for name (platform)`: the application the report is about, as far as the report says. */
function applicationOf (app: CheckReport['app']): string {
  if (app === undefined) { return '' }

  const platform = app.platform === undefined ? undefined : `(${app.platform})`
  return ` for ${[app.name, platform].filter(Boolean).join(' ')}`
}

/**
 * Write a report for a person: the findings grouped by severity, each with what to do about it.
 *
 * Plain text, no colour and no symbols: it is read in a terminal, in a CI log and in an assistant's
 * context window alike.
 *
 * @param report - The report.
 * @returns The text, ending with a newline.
 */
export function formatReport (report: CheckReport): string {
  if (!report.ran) {
    return [
      'stone check could not run.',
      '',
      `  ${report.error?.message ?? 'Unknown reason.'}`,
      `  fix: ${report.error?.fix ?? 'Run it again.'}`,
      ''
    ].join('\n')
  }

  const lines = [`stone check${applicationOf(report.app)}`, '']

  for (const severity of ['error', 'warning', 'info'] as const) {
    for (const finding of report.findings.filter((entry) => entry.severity === severity)) {
      lines.push(
        `${LABEL[severity]}  ${finding.code}`,
        `  ${finding.message}`,
        `  where: ${finding.where}`,
        `  fix:   ${finding.fix}`,
        `  docs:  ${finding.docs}`,
        ''
      )
    }
  }

  if (report.partial === true) {
    lines.push('The application could not be assembled, so some checks were skipped.', '')
  }

  const verdict = report.ok ? 'Passed' : 'Failed'
  const counts = [noun(report.summary.errors, 'error'), noun(report.summary.warnings, 'warning'), noun(report.summary.infos, 'info')]
  lines.push(`${verdict}${report.strict ? ' (strict: warnings count)' : ''}: ${counts.join(', ')}.`, '')

  return lines.join('\n')
}

import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'

/** How much of a command's output is kept in memory. The whole output always goes to the log file. */
const KEPT_OUTPUT_BYTES = 256 * 1024

/** Grace period between asking a process group to stop and forcing it. */
const KILL_GRACE_MS = 5000

/** The process groups of the commands running now, so an interrupted run can stop them all. */
const activeGroups = new Set()

/**
 * Stop every command this process started and has not seen finish.
 *
 * Called when the run is interrupted: an assistant that outlived the harness would keep editing a
 * project nobody is scoring any more, and keep spending.
 */
export function killActive () {
  for (const group of activeGroups) {
    try { process.kill(-group, 'SIGKILL') } catch { /* already gone */ }
  }
  activeGroups.clear()
}

/**
 * Quote a string so a POSIX shell reads it back as one word, whatever it contains.
 *
 * @param {string} value - The text to quote.
 * @returns {string} The quoted text.
 */
export function quote (value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`
}

/**
 * Remove the ANSI colour sequences a test runner writes.
 *
 * @param {string} text - The raw output.
 * @returns {string} The plain output.
 */
export function stripAnsi (text) {
  // eslint-disable-next-line no-control-regex
  return text.replaceAll(/\u001B\[[0-9;?]*[ -/]*[@-~]/g, '')
}

/**
 * Run a shell command to completion, with a time limit and a log file.
 *
 * The command runs in its own process group, so a time limit stops the assistant AND everything it
 * started, not only the shell that launched it. Only POSIX systems (macOS, Linux) are supported.
 *
 * It never rejects: a command that cannot start, fails or times out is a value the caller reads.
 *
 * @param {string} command - The shell command line.
 * @param {object} options - The options.
 * @param {string} options.cwd - Where to run.
 * @param {number} options.timeoutMs - The time limit.
 * @param {string} [options.logFile] - Where to write the whole output.
 * @param {Record<string, string>} [options.env] - Variables added to the environment.
 * @returns {Promise<{ code: number|null, signal: string|null, timedOut: boolean, durationMs: number, output: string }>} The outcome.
 */
export async function run (command, { cwd, timeoutMs, logFile, env = {} }) {
  const startedAt = Date.now()
  const log = logFile === undefined ? undefined : createWriteStream(logFile)
  let kept = ''
  let timedOut = false

  const child = spawn(command, {
    cwd,
    shell: true,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env }
  })

  if (child.pid !== undefined) activeGroups.add(child.pid)

  const collect = (chunk) => {
    log?.write(chunk)
    kept = (kept + chunk.toString('utf8')).slice(-KEPT_OUTPUT_BYTES)
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)

  const signalGroup = (signal) => {
    try { process.kill(-child.pid, signal) } catch { /* already gone */ }
  }

  const timer = setTimeout(() => {
    timedOut = true
    signalGroup('SIGTERM')
    setTimeout(() => signalGroup('SIGKILL'), KILL_GRACE_MS).unref()
  }, timeoutMs)

  const outcome = await new Promise((resolve) => {
    child.on('error', (error) => resolve({ code: null, signal: null, error }))
    child.on('close', (code, signal) => resolve({ code, signal }))
  })

  clearTimeout(timer)
  // Anything the command left running in its group must not outlive the run.
  signalGroup('SIGKILL')
  activeGroups.delete(child.pid)
  await new Promise((resolve) => (log === undefined ? resolve() : log.end(resolve)))

  return {
    code: outcome.code,
    signal: outcome.signal,
    timedOut,
    durationMs: Date.now() - startedAt,
    output: outcome.error === undefined ? kept : `${kept}\n${outcome.error.message}`
  }
}

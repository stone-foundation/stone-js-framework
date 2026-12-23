import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { RECIPES_ROOT, skillDocuments, Recipe } from './skillRecipeHarness'

const exec = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))

/**
 * Run what a skill teaches as a project, the way a developer runs it.
 *
 * `skillRecipes.spec.ts` imports a recipe into the test process. The spec-driven skills teach a whole
 * workflow (tests that fail first, a mocked test beside a real one, a contract that drifts), so here
 * each recipe becomes a small project on disk and `vitest` runs inside it, in a child process: the
 * tests the skill shows are the tests that run, with the application the skill shows, in the real
 * kernel, and a defect that the skill says makes a test fail is observed making it fail.
 */

/** One test of a project, as the JSON reporter of vitest reports it. */
export interface TestResult { file: string, name: string, status: 'passed' | 'failed' | 'skipped' | 'pending', message: string }

/** The vitest config of this package, so a project is run with the decorator settings of `stone test`. */
const CONFIG = ['vitest.config.ts', 'vitest.config.mjs'].map(name => join(here, '..', name)).find(existsSync) as string

/** The entry of the vitest this package depends on. */
const VITEST = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs')

/** The files a project is made of, by path relative to its root. */
export type Files = Record<string, string>

/** The files of every recipe of a skill with this name, by path. */
export function recipeFiles (recipes: Recipe[], skill: string, name: string): Files {
  const recipe = recipes.find(candidate => candidate.skill === skill && candidate.name === name)
  if (recipe === undefined) { throw new Error(`No recipe ${skill}/${name} in the skills.`) }
  return Object.fromEntries(recipe.files.map(({ file, code }) => [file, code]))
}

/** Write a project to disk, replacing what an earlier run left. */
export function writeProject (skill: string, id: string, files: Files): string {
  const root = join(RECIPES_ROOT, skill, id)
  rmSync(root, { recursive: true, force: true })

  for (const [file, code] of Object.entries(files)) {
    const target = join(root, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, code)
  }

  mkdirSync(root, { recursive: true })
  return root
}

/** The tests a run reported, and what vitest printed (the diff of a failed assertion is there, not in the report). */
export type Run = TestResult[] & { output: string }

/** Run vitest inside a project, optionally on some files only, and read every test it ran. */
export async function runProject (root: string, files: string[] = []): Promise<Run> {
  const report = join(root, '.vitest-report.json')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')))

  // A project with failing tests makes vitest exit 1: that is an answer here, not an error.
  const printed = await exec(process.execPath, [VITEST, 'run', '--config', CONFIG, '--reporter=default', '--reporter=json', `--outputFile.json=${report}`, ...files], { cwd: root, env, maxBuffer: 1 << 26 })
    .then(({ stdout, stderr }) => stdout + stderr, (error: { stdout?: string, stderr?: string }) => (error.stdout ?? '') + (error.stderr ?? ''))

  if (!existsSync(report)) { throw new Error(`vitest wrote no report in ${root}.`) }

  const json = JSON.parse(readFileSync(report, 'utf8')) as {
    testResults: Array<{ name: string, message?: string, assertionResults: Array<{ fullName: string, status: TestResult['status'], failureMessages?: string[] }> }>
  }

  const results = json.testResults.flatMap(file => file.assertionResults.length > 0
    ? file.assertionResults.map(test => ({
      file: file.name.slice(root.length + 1),
      name: test.fullName,
      status: test.status,
      message: (test.failureMessages ?? []).join('\n')
    }))
    : [{ file: file.name.slice(root.length + 1), name: '(the file did not run)', status: 'failed' as const, message: file.message ?? '' }])

  return Object.assign(results, { output: printed })
}

/** The result of the test whose name contains `part`, which must be unique in the project. */
export function testNamed (results: TestResult[], part: string): TestResult {
  const found = results.filter(result => result.name.includes(part))
  if (found.length !== 1) { throw new Error(`Expected one test named like "${part}", found ${found.length} in: ${results.map(result => result.name).join(' | ')}`) }
  return found[0]
}

/** The tests of a project that failed, by name. */
export const failedOf = (results: TestResult[]): string[] => results.filter(result => result.status === 'failed').map(result => result.name)

/** The tests of a project that passed, by name. */
export const passedOf = (results: TestResult[]): string[] => results.filter(result => result.status === 'passed').map(result => result.name)

/** A change a skill shows as a `diff` block: hunks separated by `@@`, `-` lines out, `+` lines in. */
export interface Mutation { name: string, file: string, hunks: Array<{ out: string, in: string }> }

const DIFF_FENCE = /^```diff[ \t]+mutation=([\w-]+)[ \t]+file=([\w./-]+)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm

/** Every mutation declared in the documents of a skill. */
export function mutationsOf (skill: string): Mutation[] {
  return skillDocuments(skill).flatMap(([, text]) => [...text.matchAll(DIFF_FENCE)].map(([, name, file, body]) => ({
    name,
    file,
    hunks: body.replace(/\n$/, '').split('\n@@\n').map(hunk => {
      const lines = hunk.split('\n')
      return {
        out: lines.filter(line => line.startsWith('-') || line.startsWith(' ')).map(line => line.slice(1)).join('\n'),
        in: lines.filter(line => line.startsWith('+') || line.startsWith(' ')).map(line => line.slice(1)).join('\n')
      }
    })
  })))
}

/** Apply a mutation to the project files, failing when what it removes is not there exactly once. */
export function mutate (files: Files, mutation: Mutation): Files {
  const text = files[mutation.file]
  if (text === undefined) { throw new Error(`The mutation ${mutation.name} changes ${mutation.file}, which the recipe does not have.`) }

  const changed = mutation.hunks.reduce((current, hunk) => {
    if (current.split(hunk.out).length !== 2) { throw new Error(`The mutation ${mutation.name} removes text that is not exactly once in ${mutation.file}:\n${hunk.out}`) }
    return current.replace(hunk.out, () => hunk.in)
  }, text)

  return { ...files, [mutation.file]: changed }
}

const BASH_FENCE = /^```bash[ \t]+check=([\w-]+)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm

/** The command of every `bash check=<name>` block of a skill. */
export function checksOf (skill: string): Record<string, string> {
  return Object.fromEntries(skillDocuments(skill).flatMap(([, text]) => [...text.matchAll(BASH_FENCE)].map(([, name, command]) => [name, command.trim()])))
}

/** Run a shell command from a skill in a directory: what it printed, and whether it found something. */
export async function runCheck (command: string, cwd: string): Promise<{ found: boolean, output: string }> {
  return await exec('sh', ['-c', command], { cwd }).then(
    ({ stdout }) => ({ found: stdout.trim().length > 0, output: stdout }),
    () => ({ found: false, output: '' })
  )
}

#!/usr/bin/env node
/**
 * Spec traceability: every acceptance criterion in `specs/` has a test that cites it, and every
 * acceptance test cites a criterion that exists.
 *
 *   npm run spec:check            # check the current project
 *   npm run spec:check -- --verbose
 *   node scripts/check-spec-coverage.mjs <project-root>
 *
 * How it reads your project
 * - A spec is `specs/<NNN>-<feature>.md` (`README.md` and `TEMPLATE.md` are not specs).
 * - A criterion is a heading that starts with an id: `### AC-3: a blank title is refused`.
 * - The acceptance tests of a spec are `tests/acceptance/<feature>.spec.ts` (or `.test.`, any of
 *   ts, tsx, js, mjs). A test cites a criterion when its title starts with the id:
 *   `it('AC-3: a blank title is refused', ...)`.
 *
 * What it proves: the two lists match, and no cited test is skipped. What it does not prove: that a
 * test is any good. It reads titles, it does not run anything. Run `npm test` for that.
 *
 * Exit code: 0 when everything matches, 1 when it finds a problem, 2 when it cannot read the project.
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, relative, basename, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const NOT_SPECS = new Set(['README.md', 'TEMPLATE.md'])
const TEST_FILE = /^(?<feature>.+)\.(?:spec|test)\.(?:[cm]?[jt]sx?)$/
const CRITERION_HEADING = /^#{2,6}\s+(AC-\d+)\b\s*:?\s*(.*)$/
const TEST_CALL = /\b(?:it|test)((?:\.(?:concurrent|sequential|skip|only|todo|fails|runIf|skipIf))*)\s*\(\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g
const BARE_ID = /^(AC-\d+)\b/
const SKIPPED_ALIAS = /\b(?:xit|xtest)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g
const SKIPPED_SUITE = /\b(?:xdescribe|describe\.(?:skip|todo|only))\b/g

/** Drop comments, so a test that was commented out does not count as a test. */
function stripComments (source) {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
  return withoutBlocks.replace(/^\s*\/\/.*$/gm, '')
}

function lineOf (source, index) {
  return source.slice(0, index).split('\n').length
}

function listFiles (dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? listFiles(full) : [full]
  })
}

/** Read the criteria a spec defines. */
export function readSpec (file) {
  const lines = readFileSync(file, 'utf8').split('\n')
  const criteria = []
  let inFence = false
  lines.forEach((text, index) => {
    if (/^\s*```/.test(text)) inFence = !inFence
    if (inFence) return
    const match = CRITERION_HEADING.exec(text)
    if (match) criteria.push({ id: match[1], title: match[2].trim(), line: index + 1 })
  })
  return criteria
}

/** Read the tests an acceptance file declares: the ones that count, the ones that do not, and the hazards. */
export function readTests (file) {
  const source = stripComments(readFileSync(file, 'utf8'))
  const tests = []
  for (const match of source.matchAll(TEST_CALL)) {
    const modifiers = match[1]
    const title = match[3]
    tests.push({
      title,
      id: BARE_ID.exec(title)?.[1],
      line: lineOf(source, match.index),
      skipped: /\.(?:skip|todo|skipIf)/.test(modifiers),
      only: modifiers.includes('.only')
    })
  }
  for (const match of source.matchAll(SKIPPED_ALIAS)) {
    tests.push({ title: match[2], id: BARE_ID.exec(match[2])?.[1], line: lineOf(source, match.index), skipped: true, only: false })
  }
  const suites = [...source.matchAll(SKIPPED_SUITE)].map((match) => ({ text: match[0], line: lineOf(source, match.index) }))
  return { tests: tests.sort((a, b) => a.line - b.line), suites }
}

/** Compare the specs and the acceptance tests of a project. */
export function checkProject (root) {
  const specsDir = join(root, 'specs')
  const acceptanceDir = join(root, 'tests', 'acceptance')
  const rel = (file) => relative(root, file).split(sep).join('/')
  const problems = []
  const specs = []

  if (!existsSync(specsDir) || !statSync(specsDir).isDirectory()) {
    return { fatal: `There is no specs/ directory in ${root}.` }
  }

  const specFiles = readdirSync(specsDir)
    .filter((name) => name.endsWith('.md') && !NOT_SPECS.has(name))
    .sort()
  if (specFiles.length === 0) {
    return { fatal: 'specs/ contains no spec. A spec is specs/<NNN>-<feature>.md (copy specs/TEMPLATE.md).' }
  }

  const testFiles = listFiles(acceptanceDir).filter((file) => TEST_FILE.test(basename(file)))
  const claimed = new Set()

  for (const name of specFiles) {
    const specFile = join(specsDir, name)
    const feature = name.replace(/\.md$/, '').replace(/^\d+-/, '')
    const criteria = readSpec(specFile)
    const matching = testFiles.filter((file) => TEST_FILE.exec(basename(file)).groups.feature === feature)
    matching.forEach((file) => claimed.add(file))
    const spec = { file: rel(specFile), feature, criteria: [], tests: [], expectedTests: `tests/acceptance/${feature}.spec.ts` }
    specs.push(spec)

    if (criteria.length === 0) {
      problems.push({ where: spec.file, message: 'defines no acceptance criterion. Add headings like "### AC-1: <behaviour>".' })
    }

    const seen = new Map()
    for (const criterion of criteria) {
      if (seen.has(criterion.id)) {
        problems.push({ where: `${spec.file}:${criterion.line}`, message: `${criterion.id} is defined twice (first at line ${seen.get(criterion.id)}). Ids are unique and never reused.` })
        continue
      }
      seen.set(criterion.id, criterion.line)
      spec.criteria.push(criterion)
    }

    if (matching.length === 0) {
      problems.push({ where: spec.file, message: `has no acceptance test file. Expected ${spec.expectedTests}.` })
    }

    const counted = new Map()
    const skippedIds = new Set()
    for (const file of matching) {
      const { tests, suites } = readTests(file)
      for (const suite of suites) {
        problems.push({ where: `${rel(file)}:${suite.line}`, message: `\`${suite.text}\` disables or narrows acceptance tests. Remove it.` })
      }
      for (const test of tests) {
        const where = `${rel(file)}:${test.line}`
        spec.tests.push({ ...test, file: rel(file) })
        if (test.only) {
          problems.push({ where, message: `\`only\` on "${test.title}" makes the other tests not run. Remove it.` })
        }
        if (test.id === undefined) {
          problems.push({ where, message: `"${test.title}" does not start with a criterion id. Every acceptance test starts with the id it proves, like "AC-1: ...".` })
        } else if (!seen.has(test.id)) {
          problems.push({ where, message: `"${test.title}" cites ${test.id}, which ${spec.file} does not define. Fix the id, or add the criterion to the spec first.` })
        } else if (test.skipped) {
          skippedIds.add(test.id)
          problems.push({ where, message: `${test.id} is skipped or marked todo here. A skipped test does not cover its criterion.` })
        } else {
          counted.set(test.id, (counted.get(test.id) ?? 0) + 1)
        }
      }
    }

    for (const criterion of spec.criteria) {
      criterion.tests = counted.get(criterion.id) ?? 0
      if (criterion.tests === 0 && matching.length > 0 && !skippedIds.has(criterion.id)) {
        problems.push({ where: `${spec.file}:${criterion.line}`, message: `${criterion.id} (${criterion.title}) has no test. Add it("${criterion.id}: ...") to ${rel(matching[0])}.` })
      }
    }
  }

  for (const file of testFiles) {
    if (!claimed.has(file)) {
      const feature = TEST_FILE.exec(basename(file)).groups.feature
      problems.push({ where: rel(file), message: `belongs to no spec. Expected specs/<NNN>-${feature}.md, or move or delete the file.` })
    }
  }

  return { specs, problems }
}

/** Format a result for a person. */
export function formatReport (result, { verbose = false } = {}) {
  const out = []
  for (const spec of result.specs) {
    const covered = spec.criteria.filter((criterion) => criterion.tests > 0).length
    out.push(`${spec.file}: ${covered}/${spec.criteria.length} criteria covered by ${spec.tests.length} test(s)`)
    if (verbose || result.problems.length > 0) {
      for (const criterion of spec.criteria) {
        const where = spec.tests.find((test) => test.id === criterion.id && !test.skipped)
        out.push(`  ${criterion.id.padEnd(6)} ${criterion.tests > 0 ? 'covered' : 'MISSING'}  ${where ? `${where.file}:${where.line}` : '-'}`)
      }
    }
  }
  if (result.problems.length === 0) {
    out.push('', 'spec:check passed: every criterion has a test, every test cites a criterion.')
  } else {
    out.push('', `spec:check FAILED: ${result.problems.length} problem(s)`, '')
    for (const problem of result.problems) out.push(`  ${problem.where}\n    ${problem.message}`)
  }
  return out.join('\n')
}

function main () {
  const args = process.argv.slice(2)
  const verbose = args.includes('--verbose')
  const root = resolve(args.find((arg) => !arg.startsWith('--')) ?? process.cwd())
  const result = checkProject(root)

  if (result.fatal !== undefined) {
    console.error(`spec:check cannot run: ${result.fatal}`)
    process.exit(2)
  }

  const report = formatReport(result, { verbose })
  if (result.problems.length === 0) console.log(report)
  else console.error(report)
  process.exit(result.problems.length === 0 ? 0 : 1)
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()

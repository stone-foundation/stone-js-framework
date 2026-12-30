import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createIntrospectionTools } from '../src/introspection'
import { createReportTools, stoneMcpTools } from '../src/tools'
import { cleanRecipes, extractRecipes, RECIPES_ROOT, skillDocuments } from './skillRecipeHarness'
import { checksOf, failedOf, Files, mutate, mutationsOf, passedOf, recipeFiles, runCheck, runProject, Run, testNamed, writeProject } from './skillProjects'

/**
 * The three spec-driven skills teach a workflow, so the workflow is run.
 *
 * `stone-js-spec-writing` is about a document: its template, its worked spec and its good and bad
 * criteria are read by the same rules the starter's `spec:check` uses, and by a lint of the rules the
 * skill states. `stone-js-spec-driven` and `stone-js-review` show code and tests: every recipe becomes
 * a project on disk, `vitest` runs inside it in a real kernel, and each defect the review skill names
 * is introduced into the code of the first skill, by the exact `diff` the review skill shows, and
 * observed making the test it names fail.
 *
 * Several claims here are true of the published 0.8.20 and are expected to change with an open pull
 * request: a failed validation with no handler answers 500, and `validate()` as route middleware
 * answers 500. When one of those lands, the test below that names it goes red: update the skill
 * sentence it guards, then the test.
 */

const SKILLS = ['stone-js-spec-writing', 'stone-js-spec-driven', 'stone-js-review']
const recipes = extractRecipes(SKILLS)
const handled = new Set<string>()
const documents = (skill: string): string => skillDocuments(skill).map(([, text]) => text).join('\n')

/** The same pattern `scripts/check-spec-coverage.mjs` of the spec-driven starter reads criteria with. */
const CRITERION_HEADING = /^#{2,6}\s+(AC-\d+)\b\s*:?\s*(.*)$/
const PLATFORM = /\b(HTTP|HTTPS|REST|GET|POST|PUT|PATCH|DELETE|endpoint|URL|header|cookie|status|Lambda|browser|JSON|payload)\b|`\/[\w/:-]*`/
const VAGUE = /\b(fast|quick|quickly|graceful|gracefully|user-friendly|properly|correctly|appropriate|appropriately|robust|easy|nice|nicely|as expected|etc|should)\b/i

/** The mechanical half of the criteria checklist: the form, not the meaning. */
function lintCriterion (markdown: string): string[] {
  const lines = markdown.trim().split('\n')
  const bullets = lines.filter(line => line.startsWith('- ')).map(line => /^- \*\*(Given|When|Then)\*\*/.exec(line)?.[1])
  const problems: string[] = []

  if (!CRITERION_HEADING.test(lines[0])) { problems.push('id') }
  if (bullets.join() !== 'Given,When,Then') { problems.push('gwt') }
  if (PLATFORM.test(lines.join(' '))) { problems.push('platform') }
  if (VAGUE.test(lines.join(' '))) { problems.push('vague') }

  return problems
}

/** The criteria of a spec, each with its heading and its bullets. */
function criteriaOf (spec: string): Array<{ id: string, title: string, markdown: string }> {
  return spec.split(/^(?=### AC-)/m).slice(1).map(section => {
    const markdown = section.split(/^## /m)[0].trim()
    const [, id, title] = CRITERION_HEADING.exec(markdown.split('\n')[0]) as RegExpExecArray
    return { id, title, markdown }
  })
}

const fence = (skill: string, info: string): string[] => [...documents(skill).matchAll(new RegExp('^```md ' + info + '[ \\t]*\\n([\\s\\S]*?)^```[ \\t]*$', 'gm'))].map(match => match[1])

describe('stone-js-spec-writing', () => {
  const [template] = fence('stone-js-spec-writing', 'template')
  const [workedSpec] = fence('stone-js-spec-writing', 'worked-spec')

  it('has a template with the sections the starter reads, in order', () => {
    const headings = template.split('\n').filter(line => /^#{1,2} /.test(line)).map(line => line.replace(/^(#+) .*$/, '$1') + ' ' + line.replace(/^#+ /, '').split(':')[0])

    expect(headings).toEqual(['# NNN', '## Intent', '## Rules', '## Acceptance criteria', '## Non-goals', '## Open questions', '## How the outcomes are answered here'])
    expect(template).toMatch(/^Status: draft \| accepted \| implemented$/m)
    expect(template.split('\n').map(line => CRITERION_HEADING.exec(line)?.[1]).filter(Boolean)).toEqual(['AC-1', 'AC-2'])
    expect(criteriaOf(template).filter(criterion => lintCriterion(criterion.markdown).includes('gwt'))).toEqual([])
  })

  it('has a worked spec that follows the template, with ids that run from AC-1 without a gap', () => {
    const criteria = criteriaOf(workedSpec)

    expect(criteria.map(criterion => criterion.id)).toEqual(Array.from({ length: 8 }, (_, index) => `AC-${index + 1}`))
    expect(workedSpec.split('\n').filter(line => /^## /.test(line))).toEqual(['## Intent', '## Rules', '## Acceptance criteria', '## Non-goals', '## Open questions', '## How the outcomes are answered here'])
    expect(workedSpec).toMatch(/^Status: (draft|accepted|implemented)$/m)
    expect(workedSpec).toMatch(/\| created \| 201 \|/)
    expect(workedSpec).toMatch(/\| refused \| 422 \|/)
  })

  it('has a worked spec whose every criterion passes the form checks the skill states', () => {
    expect(criteriaOf(workedSpec).map(criterion => [criterion.id, lintCriterion(criterion.markdown)]).filter(([, problems]) => (problems as string[]).length > 0)).toEqual([])
  })

  it('names no HTTP in the rules or the criteria of the worked spec, only in the last section', () => {
    const beforeMapping = workedSpec.split('## How the outcomes are answered here')[0]
    const prose = beforeMapping.split('## Non-goals')[0]

    expect(PLATFORM.test(prose)).toBe(false)
  })

  const good = fence('stone-js-spec-writing', 'criterion=good')
  const bad = [...documents('stone-js-spec-writing').matchAll(/^```md criterion=bad reason=(\w+)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm)].map(match => ({ reason: match[1], markdown: match[2] }))

  it('shows two good criteria and two bad ones, as the skill promises', () => {
    expect(good).toHaveLength(2)
    expect(bad).toHaveLength(2)
  })

  it.each(good.map((markdown, index) => [index + 1, markdown]))('good criterion %i passes every form check', (_index, markdown) => {
    expect(lintCriterion(markdown)).toEqual([])
  })

  it('has good criteria that the worked spec also contains, word for word', () => {
    const inSpec = criteriaOf(workedSpec).map(criterion => criterion.markdown.replace(/\n+$/, ''))

    expect(good.map(markdown => markdown.trim()).filter(markdown => !inSpec.includes(markdown))).toEqual([])
  })

  it.each(bad.map(({ reason, markdown }) => [reason, markdown]))('a bad criterion is caught by the "%s" check', (reason, markdown) => {
    expect(lintCriterion(markdown)).toContain(reason)
  })

  it('has edge-case questions with no placeholder left', () => {
    const text = skillDocuments('stone-js-spec-writing').find(([path]) => path === 'references/edge-cases.md')?.[1] ?? ''

    expect(text.length).toBeGreaterThan(0)
    expect(text).not.toMatch(/TODO|FIXME|XXX/)
  })

  recipes.filter(recipe => recipe.skill === 'stone-js-spec-writing').forEach(recipe => handled.add(`${recipe.skill}/${recipe.name}`))
})

describe('the MCP tools the skills name', () => {
  it('all exist', () => {
    const real = new Set([
      ...stoneMcpTools.map(tool => tool.name),
      ...createReportTools({ token: 'unused', repo: 'unused/unused' }).map(tool => tool.name),
      ...createIntrospectionTools({ get: (_key: string, fallback: unknown) => fallback } as any, join(RECIPES_ROOT, 'no-app-here')).map(tool => tool.name)
    ])
    const named = [...new Set(SKILLS.flatMap(skill => [...documents(skill).matchAll(/\bstone_[a-z_]+\b/g)].map(match => match[0])))]

    expect(named.length).toBeGreaterThan(5)
    expect(named.filter(name => !real.has(name))).toEqual([])
  })
})

describe('the projects of the spec-driven and review skills', () => {
  const BASE = recipeFiles(recipes, 'stone-js-spec-driven', 'spec-driven-app')
  const mutations = Object.fromEntries(mutationsOf('stone-js-review').map(mutation => [mutation.name, mutation]))
  const MOCKED = recipeFiles(recipes, 'stone-js-review', 'review-mocked-test')
  const results: Record<string, Run> = {}
  const directories: Record<string, string> = {}
  let committed = ''
  let mutatedContract = ''

  /** `AC-7` of the full spec, which the skill does not show: a title of 121 characters is refused. */
  const LENGTH = `
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('AC-7: a title longer than 120 characters is refused', async () => {
  const app = await createTestApp()
  const response = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: 'x'.repeat(121) } }))

  expect(response.statusCode).toBe(422)
})
`

  const without = (files: Files, ...paths: string[]): Files => Object.fromEntries(Object.entries(files).filter(([path]) => !paths.includes(path)))

  /** `contract:update`: what `stone openapi export` writes, taken here from the contract the app serves. */
  const GENERATE = `
import { mkdirSync, writeFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('writes the contract', async () => {
  const app = await createTestApp()
  const response = await app.send(makeIncomingHttpEvent({ url: '/openapi.json' }))
  mkdirSync('specs', { recursive: true })
  writeFileSync('specs/openapi.json', JSON.stringify(response.json(), null, 2))
})
`

  /** Run the projects at most four at a time: each one is a vitest of its own. */
  const runAll = async (jobs: Array<[string, () => Promise<Run>]>): Promise<void> => {
    const queue = [...jobs]
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) { results[job[0]] = await job[1]() }
    }))
  }

  const project = (id: string, files: Files, only: string[] = []): [string, () => Promise<Run>] => [id, async () => {
    directories[id] = writeProject('stone-js-spec-driven', id, files)
    return await runProject(directories[id], only)
  }]

  beforeAll(async () => {
    const generator = writeProject('stone-js-spec-driven', 'contract-source', { ...BASE, 'tests/generate-contract.spec.ts': GENERATE })
    await runProject(generator, ['tests/generate-contract.spec.ts'])
    committed = readFileSync(join(generator, 'specs', 'openapi.json'), 'utf8')

    const withContract = (files: Files): Files => ({ ...files, 'specs/openapi.json': committed })

    await runAll([
      project('green', { ...withContract(BASE), 'tests/acceptance/length.spec.ts': LENGTH }),
      project('red', without(BASE, 'app/TaskController.ts', 'app/ValidationErrorHandler.ts'), ['tests/acceptance']),
      project('no-handler', withContract(without(BASE, 'app/ValidationErrorHandler.ts')), ['tests/acceptance']),
      project('validate-middleware', mutate(BASE, mutations['validate-middleware']), ['tests/acceptance']),
      project('parameter-property', { ...mutate(BASE, mutations['parameter-property']), ...MOCKED }, ['tests/acceptance', 'tests/mocked.spec.ts']),
      project('contract-drift', { ...withContract(mutate(BASE, mutations['contract-drift'])), 'tests/acceptance/length.spec.ts': LENGTH }),
      ['validate-middleware-contract', async () => {
        const root = writeProject('stone-js-spec-driven', 'validate-middleware-contract', { ...mutate(BASE, mutations['validate-middleware']), 'tests/generate-contract.spec.ts': GENERATE })
        const run = await runProject(root, ['tests/generate-contract.spec.ts'])
        mutatedContract = readFileSync(join(root, 'specs', 'openapi.json'), 'utf8')
        return run
      }],
      ['forged-get', async () => await runProject(writeProject('stone-js-review', 'forged-get', recipeFiles(recipes, 'stone-js-review', 'review-forged-get')))],
      ['state', async () => await runProject(writeProject('stone-js-review', 'state', recipeFiles(recipes, 'stone-js-review', 'review-state')))],
      ['schema-import', async () => await runProject(writeProject('stone-js-review', 'schema-import', recipeFiles(recipes, 'stone-js-review', 'review-schema-import')))]
    ])
  }, 240_000)

  afterAll(() => { cleanRecipes(SKILLS) })

  const recipe = (skill: string, name: string, check: () => void): void => {
    handled.add(`${skill}/${name}`)
    it(`${skill}: ${name}`, check)
  }

  describe('stone-js-spec-driven', () => {
    recipe('stone-js-spec-driven', 'spec-driven-app', () => {
      // The loop's end state: every acceptance test and the contract test pass against the code shown.
      expect(failedOf(results.green)).toEqual([])
      expect(passedOf(results.green).map(name => name.replace(/^001 create a task /, ''))).toEqual(expect.arrayContaining([
        'AC-1: a valid title creates a task',
        'AC-3: the caller cannot choose the id or the done flag',
        'AC-4: a blank title is refused',
        'AC-7: a title longer than 120 characters is refused',
        'the contract derived from the code equals the committed specs/openapi.json'
      ]))
      expect(committed).toContain('"/tasks"')
      expect(committed).toContain('"maxLength": 120')
      expect(committed).toContain('"201"')
      expect(committed).toContain('"422"')
    })

    it('shows tests that fail first, for the reason the skill gives', () => {
      // The schema and the application class exist, the controller does not: a route nobody wrote is a 404.
      expect(failedOf(results.red)).toHaveLength(3)
      expect(testNamed(results.red, 'AC-1').message).toContain('expected 404 to be 201')
      expect(testNamed(results.red, 'AC-3').message).toContain('expected 404 to be 201')
      expect(testNamed(results.red, 'AC-4').message).toContain('expected 404 to be 422')
    })

    it('prints, in the red run it shows, what the red run prints', () => {
      const shown = [...documents('stone-js-spec-driven').matchAll(/^FAIL {2}(AC-\d+: .*)\nAssertionError: (expected .*)$/gm)]

      expect(shown).toHaveLength(2)
      shown.forEach(([, name, message]) => { expect(testNamed(results.red, name).message).toContain(message) })
    })

    it('keeps the criteria of the excerpt, the tests and the worked spec in step', () => {
      const excerpt = [...documents('stone-js-spec-driven').matchAll(/^### (AC-\d+): (.*)$/gm)].map(([, id, title]) => `${id}: ${title}`)
      const workedSpec = fence('stone-js-spec-writing', 'worked-spec')[0]
      const specTitles = criteriaOf(workedSpec).map(criterion => `${criterion.id}: ${criterion.title}`)
      const tests = [...BASE['tests/acceptance/create-task.spec.ts'].matchAll(/it\('(AC-\d+: [^']*)'/g)].map(match => match[1])

      expect(excerpt).toEqual(['AC-1: a valid title creates a task', 'AC-3: the caller cannot choose the id or the done flag', 'AC-4: a blank title is refused'])
      expect(excerpt.filter(title => !specTitles.includes(title))).toEqual([]) // each excerpt criterion is in the worked spec
      expect(tests).toEqual(excerpt) // spec:check: a test for every criterion, each citing a criterion that exists
      expect(specTitles.map(title => title.split(':')[0]).filter(id => !tests.some(test => test.startsWith(`${id}:`)))).toEqual(['AC-2', 'AC-5', 'AC-6', 'AC-7', 'AC-8']) // what spec:check reports as MISSING
    })

    it('leaves a refusal to the framework default when no handler is registered, and that default is not the answer of the spec', () => {
      // The other criteria still pass: only the refusal is lost. 0.8.20 answers a bare 500; with the 422 of an
      // open pull request the answer has no `errors` record. Either way AC-4 is red.
      expect(passedOf(results['no-handler'])).toEqual(expect.arrayContaining([expect.stringContaining('AC-1'), expect.stringContaining('AC-3')]))
      expect(testNamed(results['no-handler'], 'AC-4').status).toBe('failed')
      expect(testNamed(results['no-handler'], 'AC-4').message).toMatch(/expected 500 to be 422|Cannot convert undefined or null to object/)
    })

    it('has schema files that import the schema library and nothing else', () => {
      const imports = (file: string): string[] => [...BASE[file].matchAll(/^import .* from '([^']+)'$/gm)].map(match => match[1])

      expect(imports('app/schemas/NewTask.ts')).toEqual(['zod'])
      expect(imports('app/schemas/Task.ts')).toEqual(['zod'])
    })

    it('says in the skill that a spec change and a contract change go together, and runs the contract gate for the drift', () => {
      expect(documents('stone-js-spec-driven')).toContain('npm run contract:update')
      expect(testNamed(results['contract-drift'], 'the contract derived').status).toBe('failed')
    })
  })

  describe('stone-js-review', () => {
    recipe('stone-js-review', 'review-forged-get', () => {
      expect(testNamed(results['forged-get'], '/who/fixed').status).toBe('passed')
      expect(testNamed(results['forged-get'], '/who/broken').status).toBe('failed')
      expect(testNamed(results['forged-get'], '/who/broken').message).toContain('admin') // the caller named themselves
    })

    recipe('stone-js-review', 'review-mocked-test', () => {
      // The mocked test is green on the broken controller, and the acceptance test of the same criterion is red.
      expect(testNamed(results['parameter-property'].filter(result => result.file === 'tests/mocked.spec.ts'), 'AC-1').status).toBe('passed')
      const acceptance = results['parameter-property'].filter(result => result.file.startsWith('tests/acceptance'))
      expect(testNamed(acceptance, 'AC-1').message).toContain('expected 500 to be 201')
    })

    recipe('stone-js-review', 'review-state', () => {
      expect(testNamed(results.state, 'hand-built service').status).toBe('passed') // one instance remembers
      const acceptance = testNamed(results.state, 'AC-1: a created task appears in the list')
      expect(acceptance.status).toBe('failed') // the real container forgets
      expect(acceptance.message).toContain('Write the spec')
    })

    recipe('stone-js-review', 'review-schema-import', () => {
      expect(testNamed(results['schema-import'], 'web/Form.ts').status).toBe('passed')
      const broken = testNamed(results['schema-import'], 'web/BrokenForm.ts')
      expect(broken.status).toBe('failed')
      expect(broken.message).toContain("expected 'node:crypto, @stone-js/router, zod' to be 'zod'")
    })

    it('introduces `validate()` as route middleware with the diff the skill shows, and the criteria fail', () => {
      expect(testNamed(results['validate-middleware'], 'AC-1').message).toContain('expected 500 to be 201')
      expect(testNamed(results['validate-middleware'], 'AC-3').message).toContain('expected 500 to be 201')
    })

    it('shows that the contract reads the route option and does not read `validate()` as middleware', () => {
      expect(committed).toContain('"requestBody"')
      expect(mutatedContract).not.toContain('"requestBody"')
      expect(mutatedContract).toContain('"/tasks"') // the route is still there, only its body is lost
    })

    it('introduces a constructor parameter property with the diff the skill shows, and the criteria fail', () => {
      const acceptance = results['parameter-property'].filter(result => result.file.startsWith('tests/acceptance'))

      expect(testNamed(acceptance, 'AC-3').message).toContain('expected 500 to be 201')
    })

    it('introduces a contract drift with the diff the skill shows: the acceptance tests stay green, the contract test is red', () => {
      const drift = results['contract-drift']

      // The criterion of the full spec that fixes the limit (AC-7, not shown in the skill) fails with the contract.
      expect(failedOf(drift).sort()).toEqual([expect.stringContaining('AC-7'), expect.stringContaining('the contract derived from the code')])
      expect(testNamed(drift, 'the contract derived').message).toContain('specs/openapi.json disagree')
      expect(drift.output).toMatch(/maxLength[\s\S]*200|200[\s\S]*maxLength/) // the diff vitest prints names the field
      expect(drift.output).toContain('120')
      expect(passedOf(drift)).toHaveLength(3)
    })

    it('shows in the skill the failing run it gets without a handler, as 0.8.20 prints it', () => {
      // When the framework answers a refusal with 422 on its own, this prints a different message: update the block, then this test.
      const shown = [...documents('stone-js-review').matchAll(/^FAIL {2}(AC-\d+: .*)\nAssertionError: (expected .*)$/gm)]

      expect(shown).toHaveLength(1)
      shown.forEach(([, name, message]) => { expect(testNamed(results['no-handler'], name).message).toContain(message) })
    })

    it('declares every diff it shows against a file and a text the base has', () => {
      expect(Object.keys(mutations).sort()).toEqual(['contract-drift', 'parameter-property', 'validate-middleware'])
    })
  })

  describe('the spot-it commands', () => {
    const checks = checksOf('stone-js-review')
    const dir = (id: string): string => directories[id] ?? join(RECIPES_ROOT, 'stone-js-review', id)
    const check = (name: string): string => {
      handledChecks.add(name)
      return checks[name]
    }
    const handledChecks = new Set<string>()

    it('finds each read of `event.get(` in the application', async () => {
      const found = await runCheck(check('get-reads'), dir('forged-get'))

      expect(found.output).toContain('app/WhoController.ts')
      expect(found.output.split('\n').filter(line => line.includes('event.get('))).toHaveLength(1)
    })

    it('finds a test that mocks the framework, and a hand-built controller', async () => {
      const found = await runCheck(check('mocks'), dir('parameter-property'))

      expect(found.output).toContain("vi.mock('@stone-js/router'")
      expect(found.output).toContain('new TaskController(')
      expect((await runCheck(check('mocks'), dir('green'))).found).toBe(false)
    })

    it('finds a field that a service keeps', async () => {
      expect((await runCheck(check('state'), dir('state'))).output).toContain('private readonly titles: string[] = []')
      expect((await runCheck(check('state'), dir('green'))).found).toBe(false)
    })

    it('finds the error handlers of an application, and none when it has no handler', async () => {
      expect((await runCheck(check('handlers'), dir('green'))).output).toContain('app/ValidationErrorHandler.ts')
      expect((await runCheck(check('handlers'), dir('no-handler'))).found).toBe(false)
    })

    it('finds a constructor parameter property, and none in the destructured form', async () => {
      expect((await runCheck(check('param-property'), dir('parameter-property'))).output).toContain('constructor (private readonly tasks: TaskService)')
      expect((await runCheck(check('param-property'), dir('green'))).found).toBe(false)
    })

    it('lists what a change touched, so a behavior change without its spec shows', async () => {
      const root = writeProject('stone-js-review', 'diff-fixture', { 'app/a.ts': 'export const a = 1\n', 'specs/001-a.md': '# 001: a\n', 'tests/a.spec.ts': 'it("x", () => {})\n' })
      const git = (...args: string[]): void => { execFileSync('git', ['-c', 'user.name=skills', '-c', 'user.email=skills@example.test', ...args], { cwd: root, stdio: 'ignore' }) }
      git('init', '-q', '-b', 'main')
      git('add', '.')
      git('commit', '-q', '-m', 'base')
      git('update-ref', 'refs/remotes/origin/main', 'HEAD')
      git('checkout', '-q', '-b', 'feature')
      writeFileSync(join(root, 'app', 'a.ts'), 'export const a = 2\n')
      git('commit', '-q', '-am', 'change behavior')

      expect((await runCheck(check('diff-spec'), root)).output.trim()).toBe('app/a.ts')
    })

    it('has no command in the skill that is not run here', () => {
      expect([...handledChecks].sort()).toEqual(Object.keys(checks).sort())
    })
  })
})

describe('the recipes of the spec-driven skills', () => {
  it('are all tested, and every test belongs to a recipe', () => {
    const names = recipes.map(recipe => `${recipe.skill}/${recipe.name}`)

    expect(names.filter(name => !handled.has(name))).toEqual([])
    expect([...handled].filter(name => !names.includes(name))).toEqual([])
  })
})

import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { StatusTable, STATUS_DATE } from '../../components/SpecDrivenStatus'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontier/spec-driven'

/**
 * Frontier: spec-driven development.
 */
@Page(PATH, { layout: 'docs' })
export class SpecDriven implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Spec-driven development',
      description: 'Write the intent first, as something a machine can check, and judge the code by it: the loop, the file layout, the checks, the commands, the skills and where each tool stands.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontier' title='Spec-driven development' />
        <Lead>
          Spec-driven development writes the intent down first, as something a machine can check, and
          judges the code by it, whoever typed the code. This page is the reference: the loop, the
          files, the checks, the setup, the commands, the skills and where each tool stands. The
          argument, with one feature carried through the whole loop, is in the article{' '}
          <StoneLink to='/blog/spec-driven-development'>Spec-driven development</StoneLink>.
        </Lead>

        <H2>The loop</H2>
        <p>
          Five steps. Each one leaves a file a person can open, and the spec changes in the same pull
          request as the behaviour it describes.
        </p>
        <PropsTable nameHeader='Step' rows={[
          { name: '1. Spec', type: 'specs/NNN-feature.md', desc: 'The intent, the rules, acceptance criteria with ids (AC-1, AC-2…) in Given / When / Then form, non-goals, open questions and a status. A criterion is observable as an event in and a response out, and names no platform unless the feature is about one.' },
          { name: '2. Schema', type: 'app/schemas/Feature.ts', desc: 'The executable part of the spec: the shapes, as a Standard Schema (Zod in the examples). One value that the route, the form and the contract all read.' },
          { name: '3. Acceptance tests', type: 'tests/acceptance/feature.spec.ts', desc: 'One test per criterion, its title starting with the id. They boot the real application with createTestApp, send real events, and are red before the code exists.' },
          { name: '4. Code', type: 'app/…', desc: 'Handler, service, domain, until the tests are green. Nobody edits a test or a schema to make something pass. When behaviour must change, the spec changes first.' },
          { name: '5. Verify', type: 'the checks below', desc: 'Types, acceptance tests, spec traceability, the contract. Then a person reads the spec, the schema, the tests, and only then the code.' }
        ]} />

        <H2>The file layout</H2>
        <p>
          The <code>spec-driven</code> starter in the blog pack is this layout, filled in with one
          worked feature. It is listed with the other <StoneLink to='/starters'>starters</StoneLink>.
        </p>
        <Code file='project' lang='text'>{`AGENTS.md                          rules for any coding agent working in the repository
specs/
  README.md                        how specs work in this project
  TEMPLATE.md                      copy it to start a spec
  001-create-task.md               one spec per feature, numbered
  openapi.json                     the committed public contract
app/
  Application.ts                   @Validation, @OpenApi, @Routing, an adapter, @StoneApp
  schemas/NewTask.ts               what comes in
  schemas/Task.ts                  what a success answers
  schemas/ValidationProblem.ts     what a refusal answers
  domain/task.ts                   the business rule, a pure function
  TaskService.ts                   keeps nothing between events
  TaskController.ts                the route
  ValidationErrorHandler.ts        a refused request answers 422
tests/
  acceptance/create-task.spec.ts   one test per criterion, on the real kernel
  contract.spec.ts                 the derived contract equals specs/openapi.json
  spec-check.spec.ts               tests of the traceability script itself
scripts/
  check-spec-coverage.mjs          npm run spec:check
  install-skills.mjs               used by npm run agent:setup`}</Code>
        <p>
          One rule ties the folders together: the spec <code>specs/001-create-task.md</code> is tested by{' '}
          <code>tests/acceptance/create-task.spec.ts</code>. The name after the number is the feature
          name, and it is how the traceability check pairs a spec with its tests.
        </p>

        <H2>The spec</H2>
        <p>
          A spec is a page, written before the code, in the words of the person who wants the feature.
          The sections are fixed so that a reader, a script and an agent all know where to look.
        </p>
        <PropsTable nameHeader='Section' rows={[
          { name: 'Intent', type: 'prose', desc: 'One or two sentences: who needs what, and why.' },
          { name: 'Rules', type: 'facts', desc: 'What the feature always obeys: shapes, limits, defaults, what the caller cannot decide.' },
          { name: 'Acceptance criteria', type: '### AC-n: …', desc: 'One behaviour each, an id that is never reused, Given / When / Then. The id is a heading, so a script can read it.' },
          { name: 'Non-goals', type: 'list', desc: 'What the feature does not do, so nobody adds it by accident.' },
          { name: 'Open questions', type: 'list', desc: 'What is not decided. An open question is not a criterion: nothing is built or tested for it until it is answered.' },
          { name: 'How the outcomes are answered here', type: 'table', desc: 'The only section that names the context: it maps “created” and “refused” to status codes and body shapes.' }
        ]} />
        <p>
          A criterion describes behaviour, not implementation: “a blank title is refused”, not “the
          schema has <code>min(1)</code>”. If you cannot write the example, the intent is not clear
          enough yet, which is the spec doing its job.
        </p>
        <Code file='specs/001-create-task.md (one criterion)' lang='md'>{`### AC-4: a blank title is refused

- **Given** a title that is empty, or made only of spaces
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against title`}</Code>

        <H2>The schema, the route and the tests</H2>
        <p>
          The schema is the single source of shapes. The route reads it through the{' '}
          <code>validation</code> option, with <code>@Validation()</code> on the application, the form
          reads it through the <code>validator</code> service, and <code>@stone-js/openapi</code> reads
          it for the contract (see <StoneLink to='/docs/extensions/validation'>Validation</StoneLink> and{' '}
          <StoneLink to='/docs/extensions/openapi'>OpenAPI</StoneLink>). Read what the route validated
          with <code>event.getMetadataValue(&apos;validatedBody&apos;)</code>: <code>event.get</code> looks at
          route parameters, the body and the query before the metadata, so a client can fill a key you
          believed was yours.
        </p>
        <Code file='app/TaskController.ts'>{`@Post('/', { name: 'tasks.create', validation: NewTask })
@JsonHttpResponse(201)
create (event: IncomingHttpEvent): unknown {
  const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
  return this.taskService.create(input)
}`}</Code>
        <p>
          A failed schema throws a <code>ValidationError</code>, which knows nothing about HTTP.
          Register one error handler for it, so that the spec&apos;s “refused” becomes the status and the
          body the spec states (see <StoneLink to='/docs/essentials/errors'>Error handling</StoneLink>).
        </p>
        <Code file='app/ValidationErrorHandler.ts'>{`@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError): unknown {
    return { statusCode: 422, content: { message: error.message, errors: error.toIssuesRecord() } }
  }
}`}</Code>
        <H3>Acceptance tests</H3>
        <ul>
          <li>One test per criterion, in <code>tests/acceptance/&lt;feature&gt;.spec.ts</code>, with one literal <code>it(&apos;AC-n: …&apos;)</code> each. The title starts with the id.</li>
          <li>Boot the real application with <code>createTestApp()</code> and send real events with <code>makeIncomingHttpEvent</code>. Assert on the status, the body and the headers (see <StoneLink to='/docs/extensions/testing'>Testing</StoneLink>).</li>
          <li>Never mock <code>@stone-js/*</code>, and never build the event by hand. A test that does can pass while the application answers 500.</li>
          <li>Run them before the code exists. They must fail, and for the reason you expect: a 404 for a route that is not written yet.</li>
        </ul>

        <H2>Set it up</H2>
        <p>
          The starter is the fastest way. To add the loop to an existing service, install what it
          needs and keep the usual Stone.js service layout (see{' '}
          <StoneLink to='/docs/start/install'>Install &amp; create</StoneLink>).
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/validation @stone-js/openapi zod
npm i -D @stone-js/testing @stone-js/mcp-dev vitest "vite@^6.4.6" typescript`}</Code>
        <Callout kind='important' title='Keep Vite below 8 for the test runner'>
          <p>
            A fresh install of Vitest 4 resolves Vite 8, whose transformer ignores the decorator
            setting that <code>stone test</code> and <code>decoratorSemantics</code> pass to it. The
            first decorated class a test imports then fails to boot with{' '}
            <code>SetupError: Class decorators must be used with the 2023-11 decorators proposal</code>.
            Pin Vite in <code>devDependencies</code>: the starter uses <code>vite@^6.4.6</code>, and
            7.3.8 works too. Checked on Stone.js 0.8.20 with Vitest 4.1.12.
          </p>
        </Callout>
        <p>
          The scripts of the starter are the commands of the loop.{' '}
          <code>experimentalDecorators</code> stays <code>true</code> in <code>tsconfig.json</code>:
          the published typings need it, and <code>stone test</code> sets the runtime semantics for you.
        </p>
        <Code file='package.json' lang='json'>{`{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "stone test",
    "spec:check": "node scripts/check-spec-coverage.mjs",
    "contract:update": "stone openapi export -o specs/openapi.json",
    "agent:setup": "stone mcp --init && node scripts/install-skills.mjs"
  }
}`}</Code>
        <p>
          If you run Vitest with a config of your own instead of <code>stone test</code>, it needs two
          things: the decorator semantics, and the framework packages inlined, because{' '}
          <code>createTestApp</code> imports your source at run time and Node cannot load a{' '}
          <code>.ts</code> file that Vitest left external.
        </p>
        <Code file='vitest.config.ts'>{`import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics,
  test: { globals: true, include: ['tests/**/*.spec.ts'], server: { deps: { inline: ['@stone-js/'] } } }
})`}</Code>

        <H2>The checks</H2>
        <p>
          Ordered by cost. Each one covers what the others cannot, and none is enough alone.
        </p>
        <div className='table-wrap'>
          <table className='status-table'>
            <thead>
              <tr><th>Check</th><th>Command</th><th>It proves</th><th>It does not prove</th></tr>
            </thead>
            <tbody>
              <tr><td>Types</td><td><code>npm run typecheck</code></td><td>The code is consistent with the schemas and the types it uses.</td><td>Anything about behaviour.</td></tr>
              <tr><td>Acceptance tests</td><td><code>npm test</code></td><td>Each criterion&apos;s example behaves as written, through the real kernel: route matching, validation, the handler, the error handler, the status code.</td><td>That the criteria are the right ones, or that inputs nobody wrote down behave.</td></tr>
              <tr><td>Spec traceability</td><td><code>npm run spec:check</code></td><td>Every <code>AC-n</code> in <code>specs/</code> has a test citing it, every acceptance test cites an <code>AC-n</code> that exists, and none is skipped or narrowed.</td><td>That a test is any good. It reads titles and runs nothing.</td></tr>
              <tr><td>Contract</td><td><code>npm test</code> (<code>tests/contract.spec.ts</code>)</td><td>The contract the application derives from its routes and schemas equals the committed <code>specs/openapi.json</code>.</td><td>That the code obeys the spec. The contract holds shapes and statuses, not rules, and it is read from declarations: it does not know whether anything enforces them.</td></tr>
              <tr><td>Review</td><td>a person</td><td>That the spec says what was meant, and that the diff matches it. Read the spec, the schema, the tests, then the code.</td><td>Nothing automatic replaces it.</td></tr>
            </tbody>
          </table>
        </div>

        <H3>The contract, and its direction</H3>
        <p>
          <code>npm run contract:update</code> writes the contract the application derives to{' '}
          <code>specs/openapi.json</code>. You commit it, and <code>tests/contract.spec.ts</code> fails
          whenever the derived contract and the committed file differ, until you update the file on
          purpose and read the diff. The test drops the <code>servers</code> key, which is the host
          that answered and differs between a test and a deployment. Run{' '}
          <code>stone openapi export</code> yourself and the build plugin of{' '}
          <code>@stone-js/openapi</code> may print a warning about <code>.stone/tmp/openapi.json</code>:
          it concerns the optional typed-client generation, and the export is written regardless.
        </p>
        <p>
          The direction today is <strong>code to contract</strong>. The contract is derived from the
          code and compared with the file, so it catches drift. A contract you provide, which the code
          must satisfy, is <code>stone openapi check</code>, and it is planned.
        </p>

        <H2>Work with a coding agent</H2>
        <p>
          <code>AGENTS.md</code> in the starter carries the rules: read the spec first, follow the
          loop, and the forbidden shortcuts (editing a test or a schema to make it pass, mocking the
          framework, keeping state in a service, running <code>contract:update</code> to turn red into
          green). Then give the agent the framework, through{' '}
          <StoneLink to='/docs/extensions/mcp'>the MCP dev server</StoneLink>, and the skills.
        </p>
        <Code file='terminal' lang='bash'>{`npm run agent:setup        # stone mcp --init, then copies the skills into .claude/skills
node scripts/install-skills.mjs --dir ./path/to/agent/skills   # another agent's skills directory
npm run dev                # run the app once, so stone mcp can describe the real routes`}</Code>
        <p>
          <code>stone mcp --init</code> writes <code>.mcp.json</code> so your agent starts the server
          itself; restart the agent session after it. The copy script takes every <code>stone-js*</code>{' '}
          skill of the installed <code>@stone-js/mcp-dev</code>, so what you get depends on its version.
          The three skills that ship in 0.8.20 are <code>stone-js</code>, <code>stone-js-routing</code>{' '}
          and <code>stone-js-adapters</code>. Three more are written for this workflow, and they are new
          and in review.
        </p>
        <PropsTable nameHeader='Skill' rows={[
          { name: 'stone-js-spec-writing', type: 'new, in review', desc: 'For whoever writes the spec, a person or an agent interviewing one: how to state intent, write observable criteria that name no platform, find the open questions, and a checklist before a spec is accepted.' },
          { name: 'stone-js-spec-driven', type: 'new, in review', desc: 'For whoever implements it: the loop with the Stone.js specifics, the tools to call, and the shortcuts that are forbidden.' },
          { name: 'stone-js-review', type: 'new, in review', desc: 'For whoever verifies: the reading order, what each green check proves and does not prove, a verdict format, and a checklist of the defects seen in practice.' }
        ]} />
        <p>
          A skill is a folder with a <code>SKILL.md</code>, in the{' '}
          <a href='https://agentskills.io'>Agent Skills</a> format. Where it lives depends on the agent:{' '}
          <code>.claude/skills/</code> for Claude Code. A skills-compatible agent loads it when its
          description matches the task.
        </p>
        <p>
          The agent that <em>uses</em> the application is a different one, served by{' '}
          <code>@stone-js/mcp</code>: a route becomes a tool through the same guards as the HTTP route
          (see <StoneLink to='/docs/extensions/mcp-server'>the MCP server</StoneLink>).
        </p>

        <H2>The commands</H2>
        <div className='table-wrap'>
          <table className='status-table'>
            <thead>
              <tr><th>Command</th><th>What it does</th></tr>
            </thead>
            <tbody>
              <tr><td><code>npm run typecheck</code></td><td>Types.</td></tr>
              <tr><td><code>npm test</code></td><td>Runs <code>stone test</code>: the acceptance tests and the contract test, on the real application, in memory.</td></tr>
              <tr><td><code>stone test acceptance</code></td><td>Only the tests whose file name matches the filter. Use it for the red run.</td></tr>
              <tr><td><code>npm run spec:check</code></td><td>The traceability check. <code>-- --verbose</code> lists every criterion and the test that covers it. Exit 0 when everything matches, 1 on a problem, 2 when the project cannot be read.</td></tr>
              <tr><td><code>npm run contract:update</code></td><td>Rewrites <code>specs/openapi.json</code> from the application. Run it on purpose and read the diff.</td></tr>
              <tr><td><code>stone openapi</code></td><td>Prints the derived contract (needs the Node console adapter on the application).</td></tr>
              <tr><td><code>npm run agent:setup</code></td><td><code>stone mcp --init</code>, then copies the skills into <code>.claude/skills</code>.</td></tr>
            </tbody>
          </table>
        </div>

        <H2>Where each tool stands</H2>
        <p>
          Status as of {STATUS_DATE}. Shipped means on <code>main</code> and published, in review means
          a pull request is open and not merged, and planned means nothing of it exists.
        </p>
        <StatusTable />

        <H2>Limits</H2>
        <ul>
          <li>A spec can be wrong, and tests derived from it then prove the wrong thing faithfully. The loop makes the error visible and cheap to change.</li>
          <li>Tests prove only what is written. A green run says every criterion held, not that the criteria are complete.</li>
          <li>The traceability check reads test titles. An empty test with the right title passes it, so keep running the tests.</li>
          <li>The contract check runs from the code to the contract today. It catches drift, and it does not let the contract lead.</li>
          <li>The check is a script in the starter, not a framework command. Planned items are not built.</li>
        </ul>

        <SeeAlso links={[
          { title: 'Validation', path: '/docs/extensions/validation' },
          { title: 'OpenAPI', path: '/docs/extensions/openapi' },
          { title: 'Testing', path: '/docs/extensions/testing' },
          { title: 'MCP dev server', path: '/docs/extensions/mcp' },
          { title: 'MCP server', path: '/docs/extensions/mcp-server' },
          { title: 'Agent-native patterns', path: '/docs/frontier/agent-native' },
          { title: 'Starters', path: '/starters' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

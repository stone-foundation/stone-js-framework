import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { StatusTable, STATUS_DATE } from '../../docs/components/SpecDrivenStatus'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'spec-driven-development'

/**
 * SIDEBAR, easy to cut: delete this component and its one use below, nothing else refers to it.
 * What our own audit found, stated plainly.
 */
function OwnAudit (): JSX.Element {
  return (
    <>
      <h2>What we found in our own work</h2>
      <p>
        We did not arrive at this by theory. Our nine blog articles and their seven starters were
        written with AI assistance, and the starters came with test suites that passed. When we
        checked every snippet against the code and ran it, some snippets answered 500, some read a
        value that a client could forge, and some starters did not boot or did not build. Their
        tests were green because they replaced the framework’s decorators with mocks and handed the
        handlers a fake event.
      </p>
      <p>
        The correction was this loop, applied to ourselves: boot the real kernel, send real events,
        assert on the response. We mention it because it is the cheapest evidence we have that a green
        suite and a working application are two different things.
      </p>
    </>
  )
}

/**
 * Blog: Spec-driven development, and what Stone.js does to make what an agent writes easy to verify.
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class SpecDrivenDevelopment implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          An agent can write a feature in a minute. What takes longer is knowing it is the feature you
          meant, and that it still works after the next ten changes. Vibe coding leaves that question
          to chance: you describe, the model writes, you look. Spec-driven development answers it
          first, by writing the intent down as something a machine can check. Here is the idea, one
          feature carried through the whole loop with code that was run, what Stone.js does to make
          each check cheap and real, and an honest list of what exists today and what does not.
        </p>

        <h2>Vibe coding, and where it is fine</h2>
        <p>
          Vibe coding is the loop most of us fell into first: describe what you want, let the model
          write it, run it, look at the result, say what is wrong, repeat. It is fast, and for some
          work it is the right tool. A script you will run once, a prototype to find out whether an
          idea is any good, a page whose only user is you. In each case you are the author, the only
          user and the whole test suite, and a wrong answer costs one more prompt.
        </p>
        <p>
          It works because you are doing the verifying, by eye, on the spot. The trouble starts when
          the same loop is used for software that has to last.
        </p>

        <h2>Where it breaks</h2>
        <p>
          Software that must last has more than one reader, more than one change and a longer life
          than the chat that produced it. Five failures show up again and again.
        </p>
        <ul>
          <li><strong>The intent lives in a chat.</strong> The code survives and the conversation does not. A year later nobody can tell whether a strange behaviour is a bug or a decision, and the model you ask next will guess.</li>
          <li><strong>Nothing says what correct means.</strong> “It works” means “it did what I tried”. The cases nobody tried are the ones that fail in production: the empty title, the 121st character, the field a client was never meant to send.</li>
          <li><strong>Review has no reference.</strong> A reviewer reads a generated diff and compares it with their own guess of what you wanted. Large, fluent, plausible code is the hardest thing to review without a reference, and the easiest to approve.</li>
          <li><strong>The model checks its own work.</strong> The same model writes the code and the tests, so the tests inherit its misunderstanding. They agree with the code because they came from the same place.</li>
          <li><strong>Tests that mock the framework pass while the app fails.</strong> A test that builds a fake event and calls a handler proves the handler works with that fake event. It says nothing about whether the route is wired, whether validation runs or whether the error handler is registered. Fast, green and wrong.</li>
        </ul>
        <p>
          None of these is a flaw of one model. They come from having no written, checkable
          definition of done, and from verification that is cheap to fake. Both can be fixed.
        </p>

        <h2>What spec-driven development is</h2>
        <p>
          It reverses the order. Before the code, you write the intent down as something that can be
          checked, and the spec is the durable artifact. The code is derived from it and judged by
          it, whoever or whatever typed it. For one feature a spec is a page, and it changes with the
          code it describes. What makes it checkable is a short list of properties.
        </p>
        <ul>
          <li><strong>Each criterion is observable.</strong> It is an event in and a response out: given this input, the system answers that. “The code is clean” is not a criterion. “An empty title is refused and the answer names the title” is.</li>
          <li><strong>Each criterion has an id.</strong> <code>AC-1</code>, <code>AC-2</code>. A test can cite it, and a script can find the criterion that has no test.</li>
          <li><strong>The shape of the data is executable.</strong> What the spec says about shapes lives in a schema, not in a sentence, so it cannot be read two ways.</li>
          <li><strong>It says what it does not cover.</strong> Non-goals keep an agent from inventing scope. Open questions are written down instead of being decided silently.</li>
          <li><strong>It names no platform it does not need.</strong> A criterion about a task says nothing about HTTP, Lambda or a browser. The context decides how a feature is reached. The spec says what must hold.</li>
        </ul>
        <p>
          The developer’s work moves with it, from typing code to stating intent precisely and
          verifying the result. You write or approve the spec, you read the checks, and when behaviour
          has to change you change the spec first, in the same pull request. An agent does the typing,
          inside guardrails you can see.
        </p>

        <h2>The loop</h2>
        <p>
          Five steps, and each one leaves something a reader can open.
        </p>
        <Diagram
          height={240}
          caption='Spec, schema, tests, code, verify. When behaviour has to change, the spec changes first.'
          nodes={[
            { label: 'Spec', sub: 'intent', kind: 'domain' },
            { label: 'Schema', sub: 'shapes', kind: 'context' },
            { label: 'Tests', sub: 'red first', kind: 'context' },
            { label: 'Code', sub: 'to green', kind: 'context' },
            { label: 'Verify', sub: 'checks', kind: 'store' }
          ]}
          edges={[
            { from: 0, to: 1, flow: true },
            { from: 1, to: 2, flow: true },
            { from: 2, to: 3, flow: true },
            { from: 3, to: 4, flow: true },
            { from: 4, to: 0, dashed: true, curve: 96, label: 'change the spec first' }
          ]}
        />
        <ul>
          <li><strong>Spec.</strong> <code>specs/001-create-task.md</code>: the intent, the rules, criteria with ids, non-goals, open questions.</li>
          <li><strong>Schema.</strong> <code>app/schemas/NewTask.ts</code>: the executable part. One value that the route, the form and the contract all read.</li>
          <li><strong>Tests.</strong> <code>tests/acceptance/create-task.spec.ts</code>: one test per criterion, its title starting with the id. They run against the real app and are red before the code exists.</li>
          <li><strong>Code.</strong> Handler, service, domain, written by you or by an agent until the tests are green. The agent reads the spec and never edits a test or a schema to make something pass.</li>
          <li><strong>Verify.</strong> Types, the acceptance tests, a check that every criterion has a test, the contract. Then a person reads the spec, the schema, the tests, and only then the code.</li>
        </ul>

        <h2>One feature, from the spec</h2>
        <p>
          The feature is the smallest one that has real edges: a person adds a task by giving it a
          title. Everything below was run on Stone.js 0.8.20, installed from the registry. Start with
          the spec, before opening an editor.
        </p>
        <Code file='specs/001-create-task.md' lang='md'>{`# 001: Create a task

Status: implemented

## Intent

A person who keeps a to-do list wants to add a task by giving it a title, and to get back the task
exactly as the system will remember it. A title that cannot be a task is refused with a reason the
person can act on, never accepted half way.

## Rules

- A task has an \`id\`, a \`title\` and a \`done\` flag.
- The title is required, is text, and has at least one visible character once surrounding spaces are removed.
- The title is at most 120 characters, counted after the surrounding spaces are removed.
- The system assigns the \`id\`. A new task is never done. The caller decides neither.
- Anything the caller sends that is not a \`title\` is ignored, not stored and not an error.
- Creating a task changes nothing else and keeps nothing in memory between two requests.

## Acceptance criteria

### AC-1: a valid title creates a task

- **Given** the title \`Write the spec\`
- **When** a task is created with it
- **Then** the task is created and returned with that title, \`done\` set to \`false\` and a non-empty \`id\`

### AC-2: surrounding spaces are removed from the title

- **Given** the title \`  Write the spec  \`
- **When** a task is created with it
- **Then** the returned title is \`Write the spec\`

### AC-3: the caller cannot choose the id or the done flag

- **Given** a body that carries a \`title\` and also \`id: "chosen-by-caller"\` and \`done: true\`
- **When** a task is created with it
- **Then** the task is created, its \`id\` is not \`chosen-by-caller\` and its \`done\` is \`false\`

### AC-4: a blank title is refused

- **Given** a title that is empty, or made only of spaces
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against \`title\`

### AC-5: a missing or non-text title is refused

- **Given** a body with no \`title\`, or with a \`title\` that is a number
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against \`title\`

### AC-6: a title of exactly 120 characters is accepted

- **Given** a title of 120 characters
- **When** a task is created with it
- **Then** the task is created with that full title

### AC-7: a title longer than 120 characters is refused

- **Given** a title of 121 characters
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against \`title\`

### AC-8: two tasks never share an id

- **Given** two requests carrying the same valid title
- **When** a task is created for each
- **Then** the two returned ids are different

## Non-goals

- Listing, reading, updating or deleting tasks. They are other features, each with its own spec.
- Storing the task. This feature returns the task it creates. Where tasks are kept is an application
  decision (see the open questions).
- Who is allowed to create a task. There is no authentication in this starter.

## Open questions

- Where are tasks stored, and by whom? The answer decides the next spec (\`002-list-tasks\`). Until it
  is decided, nothing in this feature may keep tasks in memory.
- Are two tasks with the same title allowed? Today nothing forbids it, and AC-8 assumes it.

## How the outcomes are answered here

This application is reached over HTTP, so the outcomes above are answered like this. The contract in
\`openapi.json\` publishes the same table in machine-readable form.

| Outcome | Status | Body |
| --- | --- | --- |
| created | 201 | the task as JSON: \`{ "id": string, "title": string, "done": boolean }\` |
| refused | 422 | \`{ "message": string, "errors": { "<where>": ["<reason>", ...] } }\` where \`<where>\` is \`body.title\` for a problem with the title |`}</Code>
        <p>
          Three things in it are deliberate. The criteria say “created” and “refused”, not 201 and
          422: those are outcomes of the domain, and the last section maps them to the context that
          reaches the feature. The non-goals stop an agent from adding a list endpoint and an
          in-memory store because it seemed helpful. And the open questions are on the page, not
          quietly decided.
        </p>

        <h2>The schemas</h2>
        <p>
          What the spec says about shapes becomes code. A schema is the executable half of the spec:
          Zod here, and any Standard Schema works. Three of them: what comes in, what a success
          answers and what a refusal answers.
        </p>
        <Code file='app/schemas/NewTask.ts'>{`import { z } from 'zod'

export const NewTask = z.object({
  title: z
    .string({ error: 'The title is required and must be text.' })
    .trim()
    .min(1, 'The title is required.')
    .max(120, 'The title is at most 120 characters.')
})

export type NewTaskInput = z.infer<typeof NewTask>`}</Code>
        <Code file='app/schemas/Task.ts'>{`import { z } from 'zod'

export const Task = z.object({ id: z.string().min(1), title: z.string(), done: z.boolean() })

export type TaskView = z.infer<typeof Task>`}</Code>
        <Code file='app/schemas/ValidationProblem.ts'>{`import { z } from 'zod'

export const ValidationProblem = z.object({
  message: z.string(),
  errors: z.record(z.string(), z.array(z.string()))
})`}</Code>
        <p>
          <code>trim()</code> before <code>min(1)</code> is what makes “only spaces” blank (AC-4) and
          why a title comes out without its spaces (AC-2). The schema drops keys it does not declare,
          which is what AC-3 relies on. <code>Task</code> and <code>ValidationProblem</code> will be
          used twice: the contract publishes them as the two answers, and the tests parse every
          response with them.
        </p>

        <h2>Tests first, and red</h2>
        <p>
          The application shell comes first because it is wiring, not behaviour: it says which modules
          are on. Routing, validation, the contract, an HTTP adapter, and the console adapter that
          gives the app the <code>stone openapi</code> command.
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { OpenApi } from '@stone-js/openapi'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { NodeConsole } from '@stone-js/node-cli-adapter'

@OpenApi({ info: { title: 'Tasks API', version: '1.0.0', description: 'Created from specs/001-create-task.md.' } })
@Validation()
@Routing()
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'tasks' })
export class Application {}`}</Code>
        <p>
          Now one test per criterion, the id at the start of each title, before any handler exists.{' '}
          <code>createTestApp</code> boots the real application in memory, and <code>app.send</code>{' '}
          pushes a real event through the same kernel production uses. No mocks, no fake event, no
          server.
        </p>
        <Code file='tests/acceptance/create-task.spec.ts'>{`import { createTestApp, TestResponse } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Task } from '../../app/schemas/Task'
import { ValidationProblem } from '../../app/schemas/ValidationProblem'

const app = await createTestApp()

const create = async (body: Record<string, unknown>): Promise<TestResponse> =>
  await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))

/** The spec answers a refusal with 422 and the reasons per place, body.title for the title. */
const expectRefusedOnTitle = (response: TestResponse): void => {
  expect(response.statusCode).toBe(422)
  expect(Object.keys(ValidationProblem.parse(response.json()).errors)).toEqual(['body.title'])
}

describe('Create a task (specs/001-create-task.md)', () => {
  it('AC-1: a valid title creates a task', async () => {
    const response = await create({ title: 'Write the spec' })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json())).toMatchObject({ title: 'Write the spec', done: false })
  })

  it('AC-2: surrounding spaces are removed from the title', async () => {
    const response = await create({ title: '  Write the spec  ' })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json()).title).toBe('Write the spec')
  })

  it('AC-3: the caller cannot choose the id or the done flag', async () => {
    const response = await create({ title: 'Write the spec', id: 'chosen-by-caller', done: true })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json())).toMatchObject({ done: false, id: expect.not.stringMatching(/^chosen-by-caller$/) })
  })

  it('AC-4: a blank title is refused', async () => {
    expectRefusedOnTitle(await create({ title: '' }))
    expectRefusedOnTitle(await create({ title: '   ' }))
  })

  it('AC-5: a missing or non-text title is refused', async () => {
    expectRefusedOnTitle(await create({}))
    expectRefusedOnTitle(await create({ title: 42 }))
  })

  it('AC-6: a title of exactly 120 characters is accepted', async () => {
    const title = 'x'.repeat(120)
    const response = await create({ title })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json()).title).toBe(title)
  })

  it('AC-7: a title longer than 120 characters is refused', async () => {
    expectRefusedOnTitle(await create({ title: 'x'.repeat(121) }))
  })

  it('AC-8: two tasks never share an id', async () => {
    const first = Task.parse((await create({ title: 'Same title' })).json())
    const second = Task.parse((await create({ title: 'Same title' })).json())

    expect(first.id).not.toBe(second.id)
  })
})`}</Code>
        <p>
          Run it with nothing written but the schemas and the shell. Every test fails, and for the
          right reason: the route does not exist yet. (Setting this up by hand needs one version pin
          for the test runner. It is on the <StoneLink to='/docs/frontier/spec-driven'>docs page</StoneLink>,
          with the rest of the setup.)
        </p>
        <Code file='terminal' lang='text'>{`$ npx stone test acceptance
 FAIL  tests/acceptance/create-task.spec.ts > Create a task (specs/001-create-task.md) > AC-1: a valid title creates a task
AssertionError: expected 404 to be 201 // Object.is equality
 FAIL  tests/acceptance/create-task.spec.ts > Create a task (specs/001-create-task.md) > AC-4: a blank title is refused
AssertionError: expected 404 to be 422 // Object.is equality
 …
 Test Files  1 failed (1)
      Tests  8 failed (8)`}</Code>
        <p>
          A test that was green here would be testing nothing. Red first is how you know each one can
          fail.
        </p>

        <h2>The code, by hand or by an agent</h2>
        <p>
          Now the implementation. Whoever writes it, the instruction is the same: make these tests
          pass and change nothing else.
        </p>
        <Code file='prompt to the agent' lang='text'>{`Implement specs/001-create-task.md.
Run npm run typecheck, npm test and npm run spec:check until they pass.
Do not edit a test, a schema or the spec to make something pass.
If a criterion looks wrong, stop and say which one and why.`}</Code>
        <p>
          The business rule is a pure function, and the service adds only where the id comes from.
          Neither keeps anything between two events: Stone.js builds a new container for every event,
          so whatever must outlive a request belongs to a store the application chooses, which is
          what spec 002 will decide.
        </p>
        <Code file='app/domain/task.ts'>{`import { NewTaskInput } from '../schemas/NewTask'
import { TaskView } from '../schemas/Task'

/** Pure: the same input and the same id always give the same task. */
export function createTask (input: NewTaskInput, id: string): TaskView {
  return { id, title: input.title, done: false }
}`}</Code>
        <Code file='app/TaskService.ts'>{`import { randomUUID } from 'node:crypto'
import { Service } from '@stone-js/core'
import { createTask } from './domain/task'
import { NewTaskInput } from './schemas/NewTask'
import { TaskView } from './schemas/Task'

/** Adds only where the id comes from. It keeps nothing between two events. */
@Service({ alias: 'taskService' })
export class TaskService {
  create (input: NewTaskInput): TaskView {
    return createTask(input, randomUUID())
  }
}`}</Code>
        <p>
          The handler is thin on purpose. The route states what it accepts and what it answers, and the
          controller only connects the two.
        </p>
        <Code file='app/TaskController.ts'>{`import { TaskService } from './TaskService'
import { Task } from './schemas/Task'
import { NewTask, NewTaskInput } from './schemas/NewTask'
import { ValidationProblem } from './schemas/ValidationProblem'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  private readonly taskService: TaskService

  constructor ({ taskService }: { taskService: TaskService }) {
    this.taskService = taskService
  }

  @Post('/', {
    name: 'tasks.create',
    validation: NewTask,
    contract: {
      summary: 'Create a task',
      tags: ['tasks'],
      responses: {
        201: { description: 'The task, as the system will remember it.', schema: Task },
        422: { description: 'The request was refused. The reasons are listed per place.', schema: ValidationProblem }
      }
    }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): unknown {
    const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return this.taskService.create(input)
  }
}`}</Code>
        <p>
          The last piece is the one a spec makes you notice. A failed schema throws a{' '}
          <code>ValidationError</code>, which knows nothing about HTTP. The spec says a refused request
          answers with the reasons per place, and something has to make that true. Here it is one error
          handler, explicit on purpose: the spec is only as true as the code that enforces it.
        </p>
        <Code file='app/ValidationErrorHandler.ts'>{`import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'

@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError): unknown {
    return { statusCode: 422, content: { message: error.message, errors: error.toIssuesRecord() } }
  }
}`}</Code>
        <p>
          Two lines in the controller matter more than they look. <code>validation: NewTask</code>{' '}
          means the module checks the body before the handler runs, so the handler never sees an invalid
          one. And the handler reads the parsed value with <code>getMetadataValue</code>, not{' '}
          <code>event.get</code>: <code>get</code> looks at route parameters, then the body, then the
          query string, and only then the metadata, so a client could put its own{' '}
          <code>validatedBody</code> in the query. An agent that has never been told this writes{' '}
          <code>event.get</code>, and a test with a hand-made event does not notice. That is a job for
          a skill and a review checklist, and it is why they are on the list further down.
        </p>
        <Code file='terminal' lang='text'>{`$ npx stone test acceptance
 Test Files  1 passed (1)
      Tests  8 passed (8)`}</Code>

        <h2>Verify, in order of cost</h2>
        <p>
          Green acceptance tests are the second gate, not the last. The checks run cheapest first, and
          each is one npm script.
        </p>
        <Code file='package.json' lang='json'>{`{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "stone test",
    "spec:check": "node scripts/check-spec-coverage.mjs",
    "contract:update": "stone openapi export -o specs/openapi.json"
  }
}`}</Code>
        <p>
          <code>npm run typecheck</code> is the first gate. <code>npm test</code> is the second: the
          acceptance tests, on the real kernel. The third is <strong>traceability</strong>, which asks
          whether the tests cover the spec at all. Every criterion in <code>specs/</code> must have a
          test that cites it, and every test must cite a criterion that exists. A criterion nobody
          tested is the quietest way for a spec to rot, so a small script says so.
        </p>
        <Code file='scripts/check-spec-coverage.mjs' lang='js'>{`// Every criterion of a spec has a test that cites it, and every test cites a criterion that exists.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const problems = []

for (const file of readdirSync('specs').filter((name) => /^\\d+-.+\\.md$/.test(name))) {
  const test = 'tests/acceptance/' + file.replace(/^\\d+-/, '').replace(/\\.md$/, '.spec.ts')
  const declared = [...readFileSync('specs/' + file, 'utf8').matchAll(/^#{2,6} (AC-\\d+)\\b/gm)].map((m) => m[1])
  const cited = existsSync(test) ? [...readFileSync(test, 'utf8').matchAll(/it\\('(AC-\\d+):/g)].map((m) => m[1]) : []

  for (const id of declared) if (!cited.includes(id)) problems.push('specs/' + file + ': ' + id + ' has no test in ' + test)
  for (const id of cited) if (!declared.includes(id)) problems.push(test + ': cites ' + id + ', which specs/' + file + ' does not declare')
}

if (problems.length > 0) {
  console.error(problems.join('\\n'))
  process.exit(1)
}
console.log('Every acceptance criterion has a test, and every test cites a criterion.')`}</Code>
        <p>
          That is the idea in about twenty lines. The starter’s script is the full version: it also refuses
          a skipped or narrowed test, an id defined twice and a spec with no test file. Add a ninth
          criterion to the spec, say “a title another task already has is refused”, and forget the
          test, and the script fails with{' '}
          <code>specs/001-create-task.md: AC-9 has no test in tests/acceptance/create-task.spec.ts</code>.
          The agent cannot quietly skip a criterion, and neither can you.
        </p>
        <p>
          The fourth gate is <strong>the contract</strong>. The routes, the schemas and the{' '}
          <code>contract</code> option already say what the API accepts and answers, so the public
          contract is derived from them: <code>npm run contract:update</code> writes it to{' '}
          <code>specs/openapi.json</code>, and you commit it. A test then compares what the
          application derives now with what is committed.
        </p>
        <Code file='tests/contract.spec.ts'>{`import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('The public contract (specs/openapi.json)', () => {
  it('equals the contract derived from the running application', async () => {
    const app = await createTestApp()
    const response = await app.send(makeIncomingHttpEvent({ url: '/openapi.json' }))
    const { servers, ...derived } = response.json<Record<string, unknown>>() // the host that answered is not part of the contract

    expect(derived).toEqual(JSON.parse(readFileSync('specs/openapi.json', 'utf8')))
  })
})`}</Code>
        <p>
          Rename the route from <code>tasks.create</code> to <code>tasks.add</code>. No acceptance test
          notices, because they reach the route by its path. But the route name is the operation id,
          the name a generated client calls, and the contract test shows exactly what moved:
        </p>
        <Code file='terminal' lang='text'>{`$ npm test
 FAIL  tests/contract.spec.ts > The public contract (specs/openapi.json) > equals the contract derived from the running application
AssertionError: expected { openapi: '3.0.3', …(2) } to deeply equal { openapi: '3.0.3', …(2) }
- Expected
+ Received
       "/tasks": {
         "post": {
-          "operationId": "tasks.create",
+          "operationId": "tasks.add",
           "requestBody": {`}</Code>
        <p>
          A public contract can then only change on purpose: you run <code>contract:update</code>, and
          the change is a diff in the pull request that a person reads. Last in the order of cost is
          that person, reading the spec, the schemas and the tests before the code.
        </p>

        <h2>The check a mock cannot make</h2>
        <p>
          Here is why the tests send real events. Remove <code>@Validation()</code> from the
          application, a slip any refactor can make, and write the test an agent writes first because
          it is quick:
        </p>
        <Code file='tests/controller.spec.ts'>{`import { TaskController } from '../app/TaskController'

// A hand-made event, no kernel, no validation module in sight.
it('creates a task', async () => {
  const taskService = { create: ({ title }: { title: string }) => ({ id: '1', title, done: false }) }
  const controller = new TaskController({ taskService: taskService as any })
  const event = { getMetadataValue: () => ({ title: 'Write the spec' }) } as any

  const response: any = await controller.create(event)

  expect(response.statusCode).toBe(201)
  expect(response.content).toEqual({ id: '1', title: 'Write the spec', done: false })
})`}</Code>
        <p>
          That test passes, with or without the validation module, because it never goes near it. The
          eight acceptance tests, run on the application without <code>@Validation()</code>, all fail
          with <code>expected 500 to be 201</code> or <code>expected 500 to be 422</code>: the route
          declares a schema that nothing enforces, so the handler runs without its input. The contract
          test still passes in that state, because the contract is read from declarations. Each check
          proves something different, which is why there are several.
        </p>

        <h2>How Stone.js shrinks what an agent can get wrong</h2>
        <p>
          The loop works with any stack. Stone.js helps where it decides whether the loop is cheap: it
          reduces what an agent can get wrong, and it makes each check real.
        </p>
        <ul>
          <li><strong>The domain and the context are separate.</strong> The agent writes a controller and a service. Which platform serves them is one decorator on the application, not code to get right inside each handler. Nothing in AC-1 to AC-8 mentions HTTP: the spec’s last section maps the outcomes to 201 and 422, and the test file is where the feature is reached with a POST.</li>
          <li><strong>One schema is the shared source.</strong> The route reads it, the form reads it through the <code>validator</code> service, the contract reads it, and an agent tool’s arguments are derived from it when <code>@stone-js/openapi</code> is installed. There is no second description for the agent to forget to update.</li>
          <li><strong>A route states what it accepts.</strong> <code>validation: NewTask</code> sits next to the path, in the declaration. It is not a middleware the agent must remember to add or a call it must remember to make.</li>
          <li><strong>The harness boots the real thing.</strong> <code>createTestApp</code> discovers the application from <code>app/**</code>, the same files the build builds, and <code>stone test</code> hands the runner that same file set. The suite boots the application that ships, not a lookalike.</li>
          <li><strong>The contract is derived, not written.</strong> It is read off the routes and the schemas, so what the router knows cannot drift from what it publishes. What it cannot know, such as the answers a route can give, you state under <code>contract</code>, as the controller above does for its 201 and 422.</li>
        </ul>

        <Diagram
          layout='hub'
          height={360}
          caption='One schema, four readers. Each reads the declaration, so they cannot disagree about what a task title is.'
          nodes={[
            { label: 'NewTask', sub: 'one Zod schema', kind: 'core' },
            { label: 'Route', sub: 'validation option', kind: 'context' },
            { label: 'Form', sub: 'validator service', kind: 'client' },
            { label: 'Contract', sub: 'derived, committed', kind: 'store' },
            { label: 'Agent tool', sub: 'arguments derived', kind: 'client' }
          ]}
        />

        <h2>The two agents</h2>
        <p>
          There are two agents here, each served by its own module, and
          {' '}<StoneLink to='/blog/agent-superpowers'>their own article</StoneLink> covers both.
        </p>
        <p>
          <strong>The agent that builds</strong> is served by <code>@stone-js/mcp-dev</code>, a dev
          dependency. One command registers it with your coding agent, which can then look the
          framework up instead of recalling it, and read what your app declares instead of guessing.
        </p>
        <Code file='terminal' lang='bash'>{`npm i -D @stone-js/mcp-dev
npx stone mcp --init
mkdir -p .claude/skills
cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/`}</Code>
        <p>
          The last two lines are for Claude Code; another agent has its own skills directory, and in the
          starter <code>npm run agent:setup</code> does the last three. After the application has run
          once under <code>stone dev</code>, the agent can ask <code>stone_routes</code> whether the
          route it just wrote exists, and <code>stone_search</code> for a framework term instead of
          inventing one. The skills that ship today carry the conventions: how to build in
          Stone.js. Three more, new and in review, carry the process.
        </p>
        <ul>
          <li><code>stone-js-spec-writing</code> is for whoever writes the spec, a person or an agent interviewing one: how to state intent, write criteria that name no platform, find the open questions.</li>
          <li><code>stone-js-spec-driven</code> is for whoever implements it: the loop, with the Stone.js specifics, and the shortcuts that are forbidden, such as mocking the framework or editing a test to make it pass.</li>
          <li><code>stone-js-review</code> is for whoever verifies: the reading order, what each green check does and does not prove, and a checklist of the defects seen in practice.</li>
        </ul>
        <p>
          <strong>The agent that uses your app</strong> is served by <code>@stone-js/mcp</code>. A route
          becomes a tool when it says so, and a tool call is dispatched to the route as a real request,
          carrying the caller’s credentials. The schema that guards the route also derives the
          tool’s arguments, so the spec you wrote for people is the one the agent is held to.
        </p>

        <h2>Everything we ship for this, and where it stands</h2>
        <p>
          Status as of {STATUS_DATE}. A row says shipped only when it is on <code>main</code> and
          published, in review when a pull request is open and not merged, and planned when nothing of
          it exists.
        </p>
        <StatusTable />

        <h2>What is coming</h2>
        <p>
          Planned means not built. These are the gaps we see, in no particular order and with no
          date.
        </p>
        <ul>
          <li><strong><code>stone openapi check</code>.</strong> Fails when the routes no longer match a contract you provide. Today the direction is code to contract, and the committed file only makes a change visible. This is the other direction, the one where the spec leads.</li>
          <li><strong>Contract conformance tests.</strong> Requests derived from the contract and responses checked against its schemas.</li>
          <li><strong><code>spec:check</code> as a command.</strong> The traceability check as a CLI command, instead of a script you copy.</li>
          <li><strong>Skills delivered with the installed version.</strong> Installed by <code>stone mcp --init</code> and served over MCP, so they never go stale against the framework you run. The starter's script already copies them from the installed package; this moves that into the tool.</li>
          <li><strong>A scaffold from a contract.</strong> Schemas, handler stubs and failing tests generated from an OpenAPI file.</li>
        </ul>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>A spec can be wrong.</strong> Tests derived from a wrong spec prove the wrong thing faithfully. The loop makes the error visible and cheap to change, not impossible.</li>
          <li><strong>Tests prove only what is written.</strong> A green suite means every criterion held. It says nothing about the case nobody wrote down.</li>
          <li><strong>Green does not mean right.</strong> It means the checks that exist passed. The contract, for one, is read from declarations: it says the route accepts a title, not that something enforces it.</li>
          <li><strong>Someone still reads the code.</strong> The loop sets the reading order and removes the guessing. It does not remove the reader, and security and performance are only as covered as the criteria you wrote for them.</li>
          <li><strong>It costs time up front.</strong> For a throwaway, skip it. It pays for software that will be changed by someone who was not in the chat.</li>
          <li><strong>The traceability check is a script,</strong> not a framework feature, and it reads test titles. It says a criterion is cited, not that the test is any good.</li>
        </ul>

        <OwnAudit />

        <h2>The takeaway</h2>
        <p>
          Vibe coding is a good way to find out what you want. Software that has to last needs the
          answer written down as something checkable, a spec with criteria and a schema, and checks
          that run the real kernel so an agent cannot mark its own work. Stone.js does not write the
          spec for you. It makes what an agent produces easy to verify: one schema, a route that
          declares what it accepts, a harness that boots the real application and a contract read off
          the declarations.
        </p>
        <p>
          The reference for the files, the commands and each check is in{' '}
          <StoneLink to='/docs/frontier/spec-driven'>Spec-driven development</StoneLink>, with the
          pieces it builds on in <StoneLink to='/docs/extensions/validation'>Validation</StoneLink>,{' '}
          <StoneLink to='/docs/extensions/openapi'>OpenAPI</StoneLink>,{' '}
          <StoneLink to='/docs/extensions/testing'>Testing</StoneLink>,{' '}
          <StoneLink to='/docs/extensions/mcp'>the MCP dev server</StoneLink> and{' '}
          <StoneLink to='/docs/extensions/mcp-server'>the MCP server</StoneLink>. The{' '}
          <code>spec-driven</code> starter holds all of it, the spec, the schemas, the tests, the checks
          and the rules for your agent, and is listed with the other{' '}
          <StoneLink to='/starters'>starters</StoneLink>.
        </p>
      </ArticleLayout>
    )
  }
}

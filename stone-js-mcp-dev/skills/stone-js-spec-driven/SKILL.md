---
name: stone-js-spec-driven
description: Explains how to implement a Stone.js feature from a written spec, in the loop spec, schema, acceptance tests, code, verify, with the Stone.js specifics (one schema shared by the route, the form and the contract, the route validation option, acceptance tests that boot the real app with createTestApp, the criterion id in every test title, an explicit error handler, services that keep no state between events, a committed OpenAPI contract) and the shortcuts that are forbidden. Load when a spec exists in specs/ or a task says to implement, add or change a feature that has acceptance criteria, when asked to write acceptance tests or to work test first, or before changing a behavior that a spec or a committed contract describes.
---

# Implementing from a spec

The spec says what correct means. The schema, the tests and the code are derived from it and judged
by it. An agent that writes the code and the tests from its own reading of a chat has nothing to be
wrong against: here every check traces back to a criterion a person accepted.

If there is no spec yet, or it is `Status: draft`, or an open question blocks the work, **stop and
ask**. Write it with `stone-js-spec-writing`. Never fill the gap by guessing.

Read `AGENTS.md` if the project has one: it holds this project's commands and rules.

## The loop

| Step | Artifact | Done when |
|---|---|---|
| 1. Spec | `specs/<NNN>-<feature>.md`, criteria `AC-1`, `AC-2` ... | accepted, no open question blocks it |
| 2. Schema | `app/schemas/<Feature>.ts` | every rule of the spec that is about a shape is in it |
| 3. Acceptance tests | `tests/acceptance/<feature>.spec.ts`, one test per criterion | each one runs and is **red for the right reason** |
| 4. Code | `app/...`: handler, service, error handler | the tests are green, and no test was changed to get there |
| 5. Verify | the gates below | every gate passes, then a human reads spec, schema, tests, code |

The spec changes in the same pull request as the behavior it describes.

## 1. Read the spec

List the criteria with their ids and the status the last section gives each outcome. Each criterion
becomes one test, so the list is your plan. Call `stone_routes` to see what the app already declares
and `stone_gaps` before promising something the framework does not provide.

An excerpt of `specs/001-create-task.md`, used for the rest of this skill:

```md
### AC-1: a valid title creates a task
- **Given** the title `Write the spec`
- **When** a task is created with it
- **Then** the task is created and returned with that title, `done` set to `false` and a non-empty `id`

### AC-3: the caller cannot choose the id or the done flag
- **Given** a body that carries a `title` and also `id: "chosen-by-caller"` and `done: true`
- **When** a task is created with it
- **Then** the task is created, its `id` is not `chosen-by-caller` and its `done` is `false`

### AC-4: a blank title is refused
- **Given** a title that is empty, or made only of spaces
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against `title`
```

and its last section: created is `201` with the task, refused is `422` with `{ message, errors }`
where `errors` is keyed by place (`body.title`).

## 2. The schema is the executable half of the spec

One file per feature, in `app/schemas/`. It states the shapes and limits of the spec in a Standard
Schema (Zod in the examples), and **nothing else is allowed to restate them**.

```ts recipe=spec-driven-app file=app/schemas/NewTask.ts
import { z } from 'zod'

// specs/001-create-task.md: the title is trimmed (AC-2), required (AC-4, AC-5) and at most 120 characters (AC-6, AC-7).
// Zod drops the keys it does not know, so a caller cannot send an id or a done flag (AC-3).
export const NewTask = z.object({
  title: z.string().trim().min(1, 'The title is required.').max(120, 'The title is at most 120 characters.')
})

export type NewTaskInput = z.infer<typeof NewTask>
```

```ts recipe=spec-driven-app file=app/schemas/Task.ts
import { z } from 'zod'

// What the system answers when a task is created. The contract publishes it as the body of the 201.
export const Task = z.object({ id: z.string().min(1), title: z.string(), done: z.boolean() })
```

- The route reads it through the `validation` option (step 4). The web form and the mobile screen
  import the **same file** and run it through the `validator` service, so the person is told before
  the request leaves. `@stone-js/openapi` reads it to publish the contract. Change a rule in the spec
  first, then here, and the three follow.
- A schema file imports the schema library and nothing else. Never export a schema from a controller
  and import it from a screen: the controller drags the server (adapters, database clients, Node
  built-ins) into the browser bundle.
- Activate the module: `@Validation()` on the application class. Without it the route option is
  ignored without a word and an invalid body is accepted. See `stone-js-validation-and-errors`.

## 3. Acceptance tests first

One `it` per criterion. The title **starts with the criterion id**, so a failing test names the
criterion and `spec:check` can pair them. The test boots the real application and sends it a real
event, never a mock.

```ts recipe=spec-driven-app file=tests/acceptance/create-task.spec.ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

// specs/001-create-task.md. The other criteria (AC-2, AC-5 to AC-8) are written the same way.
describe('001 create a task', () => {
  let app: Awaited<ReturnType<typeof createTestApp>>

  beforeAll(async () => {
    app = await createTestApp() // discovers app/**, the files the CLI builds
  })

  const create = async (body: Record<string, unknown>) =>
    await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))

  it('AC-1: a valid title creates a task', async () => {
    const response = await create({ title: 'Write the spec' })
    const task = response.json() as { id: string, title: string, done: boolean }

    expect(response.statusCode).toBe(201)
    expect(task).toMatchObject({ title: 'Write the spec', done: false })
    expect(task.id.length).toBeGreaterThan(0)
  })

  it('AC-3: the caller cannot choose the id or the done flag', async () => {
    const response = await create({ title: 'Write the spec', id: 'chosen-by-caller', done: true })
    const task = response.json() as { id: string, done: boolean }

    expect(response.statusCode).toBe(201)
    expect(task.id).not.toBe('chosen-by-caller')
    expect(task.done).toBe(false)
  })

  it('AC-4: a blank title is refused', async () => {
    for (const title of ['', '   ']) {
      const response = await create({ title })
      const { errors } = response.json() as { errors: Record<string, string[]> }

      expect(response.statusCode).toBe(422)
      expect(Object.keys(errors)).toEqual(['body.title'])
    }
  })
})
```

- Assert what the spec's last section promises: the **status and the body**, for failures too. A test
  that only checks "no exception" proves nothing.
- Run them with `stone test`, never bare `vitest` (decorators, see `stone-js-testing`).
- **Run them before the code exists and read the failures.** Each test must fail for the reason the
  missing code explains. A route nobody wrote answers 404, so with the schema and the application
  class in place and no controller:

```text
FAIL  AC-1: a valid title creates a task
AssertionError: expected 404 to be 201
FAIL  AC-4: a blank title is refused
AssertionError: expected 404 to be 422
```

A test that is green before the code exists asserts nothing: fix the test. A test that fails on a
typo or an import error is not red for the right reason: fix that first.

## 4. The code

Write the smallest code that turns the tests green. The Stone.js specifics, each one a defect that
`stone-js-review` looks for:

- **Read what was validated with `event.getMetadataValue('validatedBody')`.** Never `event.get(...)`:
  `get(key)` finds a field *named* `key` in the route parameters, the body, the query and then the
  metadata, so a client can write what a trusted read expects. Use `getBody()`, `getParam()`,
  `getUser()` and `getMetadataValue()` (see `stone-js`).
- **Declare validation with the route option**, `@Post('/', { validation: NewTask })`. Do not use
  `validate()` as route middleware: it publishes nothing, the contract does not read it, and on 0.8.20
  it answers 500.
- **Write the error handler the spec's last section names.** A refusal is a `ValidationError`. Do not
  leave its answer to the framework's default: the default is not the body of your spec, and on 0.8.20
  it is a bare 500. An `@ErrorHandler` writes the status and the body the spec promises.
- **Destructure the container**: `constructor ({ tasks })`, then assign. A parameter property
  (`constructor (private readonly tasks: TaskService)`) receives the whole container and answers 500.
- **Keep no state in a service, a controller or a module variable.** The container is rebuilt for each
  event. Anything that must survive an event belongs to a store the application chooses, and the spec
  must say which (an open question until then).

The code of the example (the application class, the service, the error handler and the controller) is
in `references/worked-example.md`.

Never edit a test or the schema to make something pass. If a test is wrong, the spec is wrong or
ambiguous: change the spec first (below).

## 5. Verify

Run the gates in order of cost, and stop at the first red one:

1. Types and lint: `tsc --noEmit` and the project's lint script.
2. The acceptance tests: `stone test` (`npm test` in the starter). They run the real kernel.
3. Spec traceability: `npm run spec:check` in the starter (`scripts/check-spec-coverage.mjs`). Every
   `AC-n` of every spec has a test whose title starts with it, every such test cites a criterion that
   exists, and none is skipped. It reads titles and runs nothing. A criterion without a test is
   reported `MISSING`: with the full eight-criterion spec, the three tests above leave `AC-2`, `AC-5`,
   `AC-6`, `AC-7` and `AC-8` MISSING, which is the signal that the work is not finished.
4. The contract: `specs/openapi.json` is the committed public contract. A test compares it with the
   contract the running app derives from its routes, schemas and `contract` options. It fails when
   code and contract disagree, whichever moved. The test is in `references/worked-example.md`.

When the change was meant to move the contract, regenerate it **on purpose**, read the diff of
`specs/openapi.json` in the pull request, and commit it with the spec that explains it
(`npm run contract:update` in the starter, which runs `stone openapi export -o specs/openapi.json`).
Never regenerate it to silence a red test you do not understand.

What the gates do not prove: the contract test checks the direction code to contract only, it does
not check that responses match the schemas the contract names, and `spec:check` does not read the
tests. Green is necessary, not sufficient: hand the change to `stone-js-review`.

## Changing a behavior

Change the spec first: edit or add a criterion (a new id, the old one removed, never reworded in
place), update the last section if an answer changes, then the schema, the tests, the code and the
contract, in one pull request. A diff that changes behavior and leaves `specs/` untouched is wrong.

## Forbidden shortcuts

- Do not mock the framework: no `vi.mock('@stone-js/...')`, no hand-built controller, no hand-made
  event. Boot with `createTestApp` and `send` a real event.
- Do not edit a test, loosen an assertion, skip a test or add `.only` to get green.
- Do not edit the schema to make a failing request pass. The spec decides what is valid.
- Do not widen a criterion silently, or add behavior the spec does not describe.
- Do not keep state in a service, a controller or a module variable.
- Do not read validated input with `event.get(...)`, and do not use `validate()` as route middleware.
- Do not regenerate `specs/openapi.json` to make a test pass without reading the diff.
- Do not declare done on green tests alone: run every gate and say which you could not run.
- Do not call a command or an MCP tool that this skill and the tool list of `stone mcp` do not name.
  The traceability check is the starter's script and the contract gate is a test. Nothing checks the
  routes against a contract that was written first: do not claim that a check you ran does that.

## Tools

The `stone mcp` server (`@stone-js/mcp-dev`) answers about the real app. Call `stone_describes` first:
it says whether the tools describe the running app or a console boot.

- `stone_routes`: after step 4, the route table must match the spec's last section (method, path,
  name). A handler that never registered is absent.
- `stone_kernel`: `errorHandlers` must list `ValidationError` for any spec with a refusal.
- `stone_search`, `stone_concept` and `stone_best_practices`: look an option or a rule up instead of
  guessing its name. `stone_gaps` says what is not provided.
- `stone_adapters` and `stone_config` are reliable only after the app has run once under `stone dev`.

## Related

`stone-js-spec-writing` writes the spec. `stone-js-review` verifies the change. `stone-js-validation-and-errors`
(schemas, error handlers), `stone-js-testing` (`createTestApp`), `stone-js-routing` (route options),
`stone-js-handlers-and-events` (injection) and `stone-js` (accessors, no state) hold the details.

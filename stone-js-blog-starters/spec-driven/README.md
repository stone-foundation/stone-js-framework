# Spec-driven development

A Stone.js starter for **writing the intent first and letting checks decide whether the code matches
it**. It is built for the way many of us work now, with a coding agent writing much of the code. The
agent is fast. What is scarce is a precise statement of what "correct" means, and a way to check the
result that does not depend on the agent grading its own work.

## The problem this solves

Describe a feature to a model, accept what comes back, look at it, repeat. That is quick, and it is
fine for a throwaway. It breaks down when the code has to last:

- the intent lives in a chat that nobody will read again;
- nothing says what "correct" is, so a reviewer reads generated code with no reference;
- the tests are written by the same model that wrote the code, often against mocks, so they agree with it by construction.

Spec-driven development reverses the order. You write the intent as something checkable, you derive
the schema and the tests from it, and the code is whatever makes them pass. The spec is the durable
artifact, and your job moves from typing code to stating intent precisely and verifying the result.

Stone.js does not write the spec for you. What it does is make each check cheap, real and automatic:
the schema that validates a request is the one that feeds the contract, the test boots the real
kernel in memory, and the contract is a file you can diff.

## The loop

```
  Spec  ->  Schema  ->  Acceptance tests  ->  Code  ->  Verify
  what      the shape    one per criterion     make      types, tests,
  and why   (Zod)        (red first)           them      spec:check,
                                               green     contract
```

1. **Spec**: `specs/001-create-task.md`. The intent, the rules, eight acceptance criteria (`AC-1` to `AC-8`) in Given / When / Then form, the non-goals and the open questions.
2. **Schema**: `app/schemas/NewTask.ts`. A Zod schema. The route validates with it, the contract is read from it, and a form or a mobile screen can import the same value.
3. **Acceptance tests first**: `tests/acceptance/create-task.spec.ts`. One test per criterion, its title starts with the criterion id. They boot the real application with `createTestApp()` and send real events. They fail before the code exists.
4. **Code**: `app/TaskController.ts`, `app/TaskService.ts` and a pure function in `app/domain/task.ts`. Written until the tests are green, and no further.
5. **Verify**: the checks below, cheapest first, then a human who reads the spec, the schema and the tests before the code.

## What is in the folder

```
AGENTS.md                              rules for any coding agent working here
specs/
  README.md                            how specs work in this project
  TEMPLATE.md                          copy it to start a spec
  001-create-task.md                   the worked spec, AC-1 to AC-8
  openapi.json                         the committed public contract
app/
  Application.ts                       @Validation, @OpenApi, @Routing, @NodeHttp
  schemas/NewTask.ts                   the request, as a schema
  schemas/Task.ts                      the answer to a success
  schemas/ValidationProblem.ts         the answer to a refusal
  domain/task.ts                       the business rule, a pure function
  TaskService.ts                       where the id comes from; keeps nothing between events
  TaskController.ts                    the route
  ValidationErrorHandler.ts            a refused request answers 422 with the reasons
tests/
  acceptance/create-task.spec.ts       one test per criterion, on the real kernel
  contract.spec.ts                     the derived contract equals specs/openapi.json
  spec-check.spec.ts                   tests of the spec:check script itself
scripts/
  check-spec-coverage.mjs              npm run spec:check
  install-skills.mjs                   used by npm run agent:setup
```

## Run it

```bash
npm install
npm test                 # acceptance tests + contract test
npm run spec:check       # every criterion has a test, every test cites a criterion
npm run dev              # http://localhost:8080 by default, set PORT to change it
```

```bash
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"  Write the spec  "}'
# 201  {"id":"...","title":"Write the spec","done":false}

curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"   "}'
# 422  {"message":"...","errors":{"body.title":["The title is required."]}}
```

`GET /openapi.json` serves the contract and `GET /docs` an interactive explorer.

## What each check proves, and what it does not

No single check is enough. They are ordered by cost, and each one covers what the others cannot.

| Check | Command | It proves | It does **not** prove |
| --- | --- | --- | --- |
| Types | `npm run typecheck` | The code is consistent with the schemas and the types it uses. | Anything about behaviour. |
| Acceptance tests | `npm test` | Each criterion's example behaves as written, through the real kernel: route matching, validation, the handler, the error handler and the status code. | That the criteria are the right ones, or that inputs you did not write behave. A test is an example, not a proof. |
| Spec traceability | `npm run spec:check` | Every `AC-n` in `specs/` has a test citing it, every acceptance test cites an `AC-n` that exists, and none of them is skipped, `todo` or `only`. | That a test is any good. It reads titles, it does not run anything: an empty test with the right title passes it. Keep running `npm test`. |
| Contract | `npm test` (`tests/contract.spec.ts`) | The contract the application derives from its routes and schemas equals the committed `specs/openapi.json`: change a route, a field or a limit and the test fails until you update the file on purpose. | That the code obeys the spec. The contract holds shapes and statuses, not rules: removing `.trim()` from the schema breaks AC-2 and AC-4 and leaves the contract identical. It does not check that responses match the schemas it names either (the acceptance tests parse the answers with them). |
| Review | a person | That the spec says what was meant, and that the diff matches it. Read the spec first, then the schema, then the tests, then the code. | Nothing automatic can replace it. |

The contract check runs in one direction today: **code to contract**. The contract is derived from
the code and compared with the committed file, so it catches drift, but it does not let the contract
lead. See *Limits and what is planned* below.

## Work with a coding agent

`AGENTS.md` carries the rules: read the spec first, follow the loop, and the shortcuts that are
forbidden (editing a test or a schema to make it pass, mocking the framework, keeping state in a
service, running `contract:update` to turn red into green). `AGENTS.md` is the shared convention that
several coding agents read. Claude Code reads `CLAUDE.md`: create it with a single line, `@AGENTS.md`.

```bash
npm run agent:setup
```

This runs two things:

1. `stone mcp --init`, which writes `.mcp.json` so your agent starts `stone mcp` itself (you never start it by hand). That server gives the agent the framework's knowledge and a read-only view of this application (`stone_routes`, `stone_app`, `stone_config`), and `stone_check` runs the same checks as `stone check`. Run `npm run dev` once so it can describe the real routes, and restart your agent so it picks the entry up.
2. `scripts/install-skills.mjs`, which copies the `stone-js*` skills of the installed `@stone-js/mcp-dev` into `.claude/skills`. For another agent, run `node scripts/install-skills.mjs --dir <its skills directory>`.

`stone mcp --init --claude` does both in one command, and also writes a context file (`CLAUDE.md`)
with your modules, adapters and scripts. It takes `--cursor`, `--codex`, `--copilot`, `--gemini`,
`--antigravity`, `--agents` or `--all` for the other assistants, and `--dry-run` shows what it would
write. `agent:setup` stays for a skills directory of your choice.

Which skills to expect depends on the installed version of `@stone-js/mcp-dev`, and the script prints
what it copied. Today there are three: `stone-js`, `stone-js-routing` and `stone-js-adapters`. Three
skills written for this workflow, `stone-js-spec-writing` (state intent, write criteria),
`stone-js-spec-driven` (the loop, with the Stone.js specifics) and `stone-js-review` (review a change
made against a spec), are not in `@stone-js/mcp-dev` yet.
The script tells you when they are missing, and `AGENTS.md` carries the same rules until they ship.
Re-run `npm run agent:setup` after upgrading `@stone-js/mcp-dev`.

A prompt that works with this setup:

> Read `AGENTS.md` and `specs/README.md`. Write `specs/002-...md` for <the feature>, from `specs/TEMPLATE.md`. Do not write code yet. List your open questions.

Then review the spec like code. Only when it is agreed, ask for the tests, then the implementation.

## Add your own feature

1. `cp specs/TEMPLATE.md specs/002-list-tasks.md`, and write intent, rules, criteria. The file name after the number (`list-tasks`) is what ties it to its tests.
2. Write `app/schemas/...` for any new input or output.
3. Write `tests/acceptance/list-tasks.spec.ts`, one `it('AC-n: ...')` per criterion. Run `npm test` and `npm run spec:check`: both must fail, for the reason you expect.
4. Write the handler and the domain until `npm test` is green.
5. `npm run typecheck`, then `npm run contract:update`, then read the diff of `specs/openapi.json`. It must be exactly the change the spec describes.
6. Commit the spec, the schema, the tests, the code and the contract together.

The spec asks where tasks are stored before it lists them: that is the open question in
`001-create-task.md`. This starter keeps nothing between two requests on purpose, because Stone.js
builds a new container for every event. When you add storage, put it behind a service that talks to
a store you choose (a database, a cache, a queue), and bind a fake store in tests with
`createTestApp({ bindings: { ... } })`.

## About the contract

`npm run contract:update` runs `stone openapi export -o specs/openapi.json`, the framework command that
boots the application and writes the document its routes and schemas describe. `tests/contract.spec.ts`
derives the same document from the booted application and compares it, with the `servers` entry left
out because it names the host that answered and differs between a test, a laptop and a deployment.

The module's own routes (`/openapi.json` and `/docs`) are not part of the contract: it lists what
your application declares, and an `operationId` is unique.

## Limits and what is planned

- **The contract does not lead yet.** Today the contract is derived from the code and compared with a committed copy. A command that takes a contract you provide and fails when the routes no longer match it (`stone openapi check`) is planned, and so is checking real responses against the contract's schemas from `@stone-js/testing`. Neither exists today.
- `spec:check` is a script in this project. Making it a `stone` command is planned.
- Skills served to the agent over MCP, so there is nothing to install or update, are planned. Today `stone mcp --init` (or `agent:setup`) copies the skills of the installed version.
- A scaffold that generates schemas, handler stubs and failing tests from a contract is planned.
- A failed validation answers `422` by itself, with a message and no reasons. `app/ValidationErrorHandler.ts` adds the reasons per place that the spec's `422` row promises, and the handler of the application wins. Keep it.
- There is no authentication and no storage, on purpose: one feature, carried end to end.

## Learn more

- [Validation](https://stonejs.dev/docs/extensions/validation): schemas, the `validation` route option, the `validator` service for forms.
- [OpenAPI](https://stonejs.dev/docs/extensions/openapi): what the contract is derived from, and `stone openapi export`.
- [Testing](https://stonejs.dev/docs/extensions/testing): `createTestApp` and the event factories.
- [MCP dev server](https://stonejs.dev/docs/extensions/mcp): `stone mcp` and the skills.
- [Error handling](https://stonejs.dev/docs/essentials/errors).

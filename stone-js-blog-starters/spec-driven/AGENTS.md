# AGENTS.md

Rules for any coding agent working in this repository. This project is **spec-driven**: the spec says
what is correct, and the code is judged against it. Read this file, then `specs/README.md`, before you change anything.

## Before you write code

1. Find the spec for the task in `specs/` (`specs/NNN-<feature>.md`) and read it whole: intent, rules, acceptance criteria, non-goals, open questions.
2. If no spec covers the task, **stop and write one** from `specs/TEMPLATE.md`, or ask the person. Do not code a behaviour that no criterion describes.
3. If the spec has an open question that changes what you would build, ask. Do not guess and do not close it yourself.

## The loop

1. **Spec**: criteria with ids (`AC-1`, `AC-2`, ...). Change the spec first when behaviour must change.
2. **Schema**: `app/schemas/<Feature>.ts`, a Zod schema. It is the single source of truth for a shape: the route, the contract and any form import it.
3. **Tests first**: `tests/acceptance/<feature>.spec.ts`, one test per criterion, the title starts with the id (`it('AC-3: ...')`). Run them and see them fail before the code exists.
4. **Code**: handler, service, pure domain in `app/`. Write only what makes the tests pass.
5. **Verify**, in this order: `npm run typecheck`, `npm test`, `npm run spec:check`. The spec changes in the same change as the behaviour.

## Commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Types. |
| `npm test` | Acceptance tests (the real application, in memory) and the contract test. |
| `npm run spec:check` | Every `AC-n` in `specs/` has a test that cites it, and every acceptance test cites an existing `AC-n`. |
| `npm run contract:update` | Rewrites `specs/openapi.json` from the application. Run it on purpose, and read the diff. |
| `npm run dev` | Starts the application. Run it once so `stone mcp` can describe the real routes. |
| `npm run agent:setup` | Registers `stone mcp` for your agent and copies the Stone.js skills. |

## Forbidden shortcuts

- **Never edit a test, a schema or `specs/openapi.json` to make a check pass.** If one of them is wrong, say so and change the spec first, then the test, then the code.
- **Never widen or narrow a criterion silently.** A behaviour that is not in a criterion is not allowed, and a criterion you do not meet is a failure, not a detail.
- **Never mock `@stone-js/*`.** Acceptance tests boot the real application with `createTestApp()` and send real events with `makeIncomingHttpEvent`. A test that mocks the framework can pass while the application answers 500.
- **Never skip or narrow a test** (`it.skip`, `it.todo`, `it.only`, `describe.skip`). `spec:check` fails on them.
- **Never keep state in a service, a module variable or a class field.** Stone.js builds a new container for every event, so state is lost between two requests. What must survive a request belongs to a store the application chooses, behind its own service.
- **Never run `contract:update` just to turn red into green.** Read the diff of `specs/openapi.json`. It must be exactly the change the spec describes.
- **Never invent a criterion, a route or a field** that the spec does not state. Propose it in the spec.

## Stone.js facts that matter here

- Validate with the route option: `@Post('/', { validation: NewTask })`, with `@Validation()` on the application. The route option is what the contract and an agent's tool arguments are derived from.
- Read the parsed input with `event.getMetadataValue('validatedBody')`. Do not use `event.get('body')` for input: `get(key)` looks in the route parameters, the body, the query and the metadata, so a client can fill a key you believed was yours (a request that carries a field named `validatedBody` is refused with a `422`, but do not rely on it). Use `getBody()`, `getQuery()`, `getParam()`, `getUser()`.
- A failed validation throws `ValidationError`, which answers `422` with a message and no reasons when nothing else handles it. `app/ValidationErrorHandler.ts` adds the reasons per place the spec describes, and the handler of the application wins. Keep it.
- The container hands a proxy to the constructor: destructure it (`constructor ({ taskService })`), never `constructor (private readonly taskService)`.
- Decorators are TC39 (2023-11). `tsconfig.json` sets `experimentalDecorators: true` because the published typings need it. Do not change it. Run tests with `npm test` (`stone test`), which sets the decorator semantics for you.
- A service is `@Service({ alias: 'taskService' })`. Put business rules in plain functions under `app/domain/` so they run the same way from a route, a test or a command.

## Definition of done

- `npm run typecheck`, `npm test` and `npm run spec:check` pass.
- The spec is updated in the same change, and every criterion that changed has its test.
- If the public behaviour changed on purpose, `specs/openapi.json` changed in the same commit and its diff is what the spec describes.
- You say what you could not verify.

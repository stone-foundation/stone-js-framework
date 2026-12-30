---
name: stone-js-review
description: Explains how to review a change that was written against a spec in a Stone.js app, by a person or an agent, the reading order (spec, schema, tests, then code), what each green check proves and does not prove, a procedure, a verdict format, and a checklist of the Stone.js defects seen in practice (forgeable event.get, tests that mock the framework, state kept in services, a missing error handler, a schema imported from a controller into a browser bundle, validate() as route middleware, a contract or spec not updated, constructor parameter properties, adapter ordering). Load when asked to review, verify or approve a pull request or a generated change, before declaring an implementation done, when green tests are not trusted, or when tests pass but the app answers 500.
---

# Reviewing a change against its spec

A green suite is evidence, not a verdict. A model that writes the code also writes the checks, often
against mocks, so it can pass every one of them and still ship an app that answers 500. The reviewer
holds the spec, reads what the checks really exercise, and looks for the defects below.

Review as if you did not write the change, even when you did: run every check yourself instead of
trusting a report that they pass.

## Reading order

1. **The spec** (`specs/<NNN>-*.md`). Intent, rules, criteria, non-goals, open questions. Did the
   diff touch it? A behavior change with `specs/` untouched is wrong before you read a line of code.
2. **The schema** (`app/schemas/*`). Does each rule of the spec appear in it, once? Does the file
   import only the schema library?
3. **The tests** (`tests/acceptance/*`). Read the **diff of the tests before the diff of the code**:
   a loosened assertion, a removed case, a `skip` or an `only` widens a criterion. One test per
   criterion, the id first in the title, the real kernel, status and body asserted.
4. **The code** (`app/*`), against the checklist below.
5. **The contract** (`specs/openapi.json`) and the last section of the spec: do they agree with the
   routes and the answers?

## What the green checks prove

| Check | It proves | It does not prove |
|---|---|---|
| Types and lint | the code is well formed | any behavior |
| Acceptance tests (`stone test`) | the criteria they assert hold, for the events they send, through the real kernel | a criterion nobody tested; what a real adapter does with a raw request (body parsing, headers); the `onTerminate` hook; anything a mock replaced |
| `spec:check` | every `AC-n` has a test citing it, every cited id exists, no cited test is skipped | that a test asserts the right thing: it reads titles and runs nothing |
| The contract test | the contract derived from the code equals the committed file | that the spec is met, that responses match the schemas, or that routes follow a contract written first (it compares code to contract only) |
| Review | the rest | |

## Procedure

1. Run the gates yourself: types, `stone test`, `npm run spec:check`, the contract test.
2. List the criteria. For each: which test proves it, and does that test assert the spec's `Then`?
3. Run the checklist in `references/defects.md`, each item by its "spot it" command or reading.
4. Compare the route table (`stone_routes`) and the registered error handlers (`stone_kernel`) with the
   spec's last section.
5. Write the verdict.

## The checklist

Each row is a defect that shipped or nearly shipped. `references/defects.md` gives, for each, how to
spot it, the failing run, and the fix, with examples that were run.

| # | Defect | Spot it | Fix |
|---|---|---|---|
| 1 | A trusted value read with `event.get(...)` | `grep -rn "event\.get(" app/` | `getBody()`, `getParam()`, `getUser()`, `getMetadataValue()` |
| 2 | Tests that mock the framework | `vi.mock('@stone-js`, `new XController(`, a hand-made event, no `createTestApp` | boot with `createTestApp`, `send` a real event |
| 3 | State kept in a service, a controller or a module | a field, array, `Map` or counter that is written and read in different requests | a store the application chooses, named in the spec |
| 4 | No explicit error handler | no `@ErrorHandler` for `ValidationError` (`stone_kernel`) | a handler returning the status the spec promises |
| 5 | A schema imported from a controller into a browser bundle | a `web` or screen file whose imports reach `app/*Controller` | the schema in `app/schemas/`, importing only the schema library |
| 6 | `validate()` as route middleware | `middleware: [validate(` | the route option `validation` |
| 7 | The contract or the spec not updated | behavior changed, `specs/` untouched or `specs/openapi.json` unchanged | update the spec first, then regenerate the contract on purpose |
| 8 | A constructor parameter property | `constructor (private` in `app/` | destructure: `constructor ({ tasks })`, then assign |
| 9 | Adapter ordering | no adapter, or several adapters that rely on the order of the decorators | an adapter is mandatory; pin the target or check `stone_adapters` |

Also look at the diff itself: tests edited in the same change as the code they judge, `.skip`, `.only`,
`xit`, `as any` or `@ts-expect-error` added to silence a test, snapshots rewritten wholesale, a
criterion deleted, `@Validation()` missing from the application (the route option is then ignored and
an invalid body is accepted).

## The verdict

Write it in this shape, so a person can act on it:

```text
Spec: specs/001-create-task.md, status accepted
Gates run: types ok, stone test 12/12, spec:check ok, contract ok
Criteria: AC-1 proved by tests/acceptance/create-task.spec.ts:14 ... AC-6 NOT PROVED (no test)
Defects: [2] tests/unit/task.spec.ts:9 mocks @stone-js/router. [4] no handler for ValidationError.
Not verified: behavior behind a real adapter (body parsing, headers); contract direction contract to code
Verdict: changes needed
```

Name each criterion proved or not, each defect with `file:line`, and what you could not verify.

## Forbidden shortcuts

- Do not approve on a green run alone, or on the author's statement that it is green.
- Do not read the code before the spec and the tests.
- Do not fix a failing test to make a review pass: report it.
- Do not count a test that mocks the framework as proof of a criterion.
- Do not accept a regenerated `specs/openapi.json` without reading its diff.
- Do not mark a criterion proved without finding the assertion that checks its `Then`.
- Do not claim a check ran that you did not run.

## Tools

`stone mcp` (`@stone-js/mcp-dev`) describes the real app. Call `stone_describes` first, to know
whether it describes the running app or a console boot.

- `stone_routes`: the route table against the spec's last section (method, path, name, middleware).
- `stone_kernel`: the registered error handlers. `ValidationError` must be there for a refusal.
- `stone_adapters` and `stone_config`: which adapter was selected and the resolved settings, reliable
  only after the app has run once under `stone dev`.
- `stone_providers` and `stone_app`: what is registered, and a summary of the app.
- `stone_best_practices` and `stone_gaps`: the conventions and the known gaps, to cite in a review.

## Related

`stone-js-spec-writing` (the spec), `stone-js-spec-driven` (the loop the change should have followed),
`stone-js-testing`, `stone-js-validation-and-errors`, `stone-js-common-errors` (symptom to cause),
`stone-js-adapters` (selection), `stone-js` (accessors, no state).

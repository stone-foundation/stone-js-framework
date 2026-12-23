---
"@stone-js/mcp-dev": patch
---

docs(mcp-dev): three skills to build from a written spec, write it, implement it test first, and review the result

An agent that is told "add this feature" writes the code, and the checks that judge it, from its own reading of a chat, often against mocks. The result can pass every test it wrote and still answer 500. These three skills make the spec the reference and make each check run the real kernel:

- `stone-js-spec-writing`: how to state the intent, the rules, numbered Given/When/Then acceptance criteria that are observable as an event in and a response out, the non-goals and the open questions. It carries the template, a checklist, two good and two bad criteria with the reason, the questions that expose edge cases and a complete worked spec.
- `stone-js-spec-driven`: the loop spec, schema, acceptance tests, code, verify, with the Stone.js specifics (one schema shared by the route, the form and the contract, the route `validation` option, `createTestApp` acceptance tests with the criterion id in each title, an explicit error handler, no state in a service, a committed OpenAPI contract) and the shortcuts that are forbidden.
- `stone-js-review`: the reading order (spec, schema, tests, code), what each green check proves and does not prove, a verdict format, and a checklist of nine defects seen in practice: a forgeable `event.get`, tests that mock the framework, state kept in a service, a missing error handler, a schema imported from a controller into a browser bundle, `validate()` as route middleware, a contract or spec not updated, a constructor parameter property and adapter ordering.

Every example is run by `tests/skillRecipesSpecDriven.spec.ts`: each recipe becomes a project on disk and `vitest` runs inside it, so the acceptance tests the skill shows run against the application it shows. Each defect of the review skill is introduced into that application by the exact `diff` the skill shows and observed making the test it names fail, and the "spot it" commands are run against the broken and the fixed project. The test also checks that the skills name only MCP tools that exist, that the template and the worked spec follow the format `spec:check` reads, and that the good and bad criteria pass and fail the checks the skill states.

`@stone-js/openapi` is now a development dependency of the package, to run the contract example. Nothing changes at run time: the package only ships more text. An application that already installed the skills should copy the new ones.

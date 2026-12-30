---
"@stone-js/mcp-dev": patch
---

docs(mcp-dev): the skills for the core, for errors and for tests, each example replayed by the test suite

An agent that builds a Stone.js application with `stone mcp` loads these skills, so a skill that teaches something the framework does not do produces wrong code with confidence. The three skills the package shipped were thin and partly wrong (for example, they showed `@Get` on the application class, which never registers a route and answers 404).

Nine skills now cover the core and the way a project is tested and built:

- `stone-js`: the model, the three forms, the two paradigms, no state between events, the event accessors and the decorator semantics.
- `stone-js-routing`: handlers, route options, groups, key routing, pages, route names and parameters.
- `stone-js-config`: the Blueprint, the `stone.*` keys, the two ways to activate a module, and why `set` on an object replaces it.
- `stone-js-handlers-and-events`: the three handler forms, injection, hooks, middleware and providers.
- `stone-js-validation-and-errors`: validating input, error handlers and the default error body.
- `stone-js-auth`: authentication, abilities and policies.
- `stone-js-testing`: `stone test`, `createTestApp`, and what it does not exercise.
- `stone-js-build-and-cli`: the commands, `stone.config.mjs`, the build passes and what a bundle needs to start.
- `stone-js-common-errors`: a table from the exact symptom to the cause and the fix.

Every fenced example tagged `recipe=` in these skills is written to disk exactly as shown, imported like application code and booted in a real kernel by the new `tests/skillRecipes.spec.ts`. The assertions are the claims the skill makes, so a claim the framework stops honouring fails the build. A second test checks the form of every skill (frontmatter, length, no dead reference).

Nothing changes at run time: the package only ships more and better text. An application that already installed the skills should copy the new ones.

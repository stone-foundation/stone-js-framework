---
"@stone-js/blog-starters": patch
---

feat(blog-starters): add the opt-in `spec-driven` starter

A starter for spec-driven development, carrying one worked feature ("create a task") through the whole loop: a spec with numbered acceptance criteria (`specs/001-create-task.md`), the schema, acceptance tests that boot the real application with `createTestApp` and cite their criterion id in the title, a pure domain, the committed public contract (`specs/openapi.json`) and a test that fails when the code and the contract disagree.

It ships its own checks: `npm run spec:check` fails when a criterion has no test, when a test cites an id the spec does not define, or when a cited test is skipped; `npm run contract:update` rewrites the contract on purpose through `stone openapi export`. `AGENTS.md` gives a coding agent the rules of the loop and the shortcuts it must not take, and `npm run agent:setup` registers `stone mcp` and copies the `stone-js*` skills of the installed `@stone-js/mcp-dev`.

Request it with `npm create @stone-js@latest my-app -- --starters @stone-js/blog-starters --starter spec-driven`.

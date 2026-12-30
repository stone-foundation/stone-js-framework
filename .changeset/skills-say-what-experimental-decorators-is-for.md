---
"@stone-js/mcp-dev": patch
---

docs(mcp-dev): the `stone-js` skill no longer tells an agent to never enable `experimentalDecorators`

The skill said "Never use `reflect-metadata` or `experimentalDecorators`" and listed enabling the flag as an anti-pattern, while every starter sets `experimentalDecorators: true` in `tsconfig.json`. An agent that followed the skill removed the flag and the project stopped compiling (`TS1241` and `TS1270` on `@Get(...)`), because the published decorator signatures are the legacy `MethodDecorator` shape on purpose. The runtime is TC39 2023-11 either way. The skill now says exactly that: keep the flag for the type checker, never add `reflect-metadata`, and run tests with `stone test` or, in your own Vitest config, with `decoratorSemantics` from `@stone-js/testing/vitest` (plus `server.deps.inline: ['@stone-js/']`, which `stone test` also sets). It also says what was checked: the published 0.8.20 packages pass on Vite 6.4.6 and 7.3.8, and fail with the same `SetupError` on Vite 8, which ignores the `esbuild` option. `CONTRIBUTING.md` carried the same sentence and is corrected too. No behaviour changes.

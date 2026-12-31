---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the agent-superpowers starter builds, runs and is tested for real

The starter could not be built from the registry. `app/Application.ts` imported and used `McpDev` from `@stone-js/mcp-dev`, which does not export it (the module is development tooling: the CLI discovers it, nothing goes in `app/`):

```
"McpDev" is not exported by "node_modules/@stone-js/mcp-dev/dist/index.js"
```

`npm test` still passed, because the tests mocked `McpDev` and every other framework decorator, and faked the event. A second defect hid behind it: `TaskService` kept its tasks in a field, but the container is rebuilt for every event, so `POST /tasks` answered `{"id":1}` twice and `GET /tasks` answered `[]`.

The starter now follows the article it goes with:

- No decorator for `@stone-js/mcp-dev`. The project tool `project_notes` is declared in `stone.config.mjs` with `defineBuilderConfig({ mcpDev: { tools } })`, without arguments, because a tool with an `inputSchema` stops `stone mcp` from starting on 0.8.20.
- `@stone-js/mcp` is shown too: `@Mcp()` on the application and an `mcp` option on `GET /tasks` and `POST /tasks` make `list-tasks` and `create-task` available at `/mcp`.
- The tasks live in a store the app chooses (`TaskStore`, with `MemoryTaskStore` as the reference: one array per process, documented as such). The service holds no state. A refused title is a `422` with a reason over HTTP and a failed tool result for an agent. The title is read from the body only.
- The README says what is true: the tool names, that the agent starts `stone mcp` itself from `.mcp.json`, that `.stone/app-context.json` is a snapshot read when the server starts, and what the starter does not do.
- The mocked tests are replaced by 24 behavioural tests. Three files boot the real app with `createTestApp` and assert status, body and headers; one drives `stone mcp` with the official MCP SDK client over stdio, and starts `stone dev` on a free port so the snapshot is published for real. Run against the previous app they fail.
- `vite` is pinned to 7 in `devDependencies`: Vitest takes Vite 8 from the registry, which does not lower the 2023-11 decorators, so any test importing a decorated class failed with `SetupError`. `@stone-js/testing` and the MCP SDK, which the tests need, are declared.

Verified from the registry: a fresh copy installs with `npm install`, `npm test` passes, `stone build` produces `dist/server.mjs` without any `mcp-dev` code, and the built server and `stone dev` answer real HTTP and MCP calls.

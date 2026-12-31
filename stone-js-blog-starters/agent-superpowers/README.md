# Agent superpowers

A small tasks API that shows both MCP modules of Stone.js, the recipe from
[Give your coding agent Stone.js superpowers](https://stonejs.dev/blog/agent-superpowers).

| | Serves | Where it lives |
|---|---|---|
| `@stone-js/mcp-dev` | the agent that **builds** your app | a dev dependency and `stone.config.mjs`. Nothing in `app/`, nothing in a production build |
| `@stone-js/mcp` | the agent that **uses** your app | `@Mcp()` on the application, and an `mcp` option on each route that becomes a tool |

## Run it

```bash
npm install
npm run dev     # http://localhost:8080, or PORT=3000 npm run dev
```

```bash
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"Write the spec"}'
# 201 {"id":1,"title":"Write the spec"}
curl localhost:8080/tasks
# [{"id":1,"title":"Write the spec"}]
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"  "}'
# 422 {"error":"A task needs a title of 1 to 120 characters."}
```

Where the tasks live is a choice the app makes, not the framework. Stone.js keeps nothing between
events (the container is rebuilt for every one), so a field on a service would start empty each time.
`app/TaskStore.ts` is the store this starter picks: one array per process, lost on restart, not shared
between instances, and on a function platform one per warm container. It is enough to run the example
on a long-lived Node server. Before you depend on the data, register your own service under the
`taskStore` alias (a database) instead of `MemoryTaskStore`. The domain (`app/TaskService.ts`) holds no
state and does not know which store it gets.

## The agent that builds your app: `stone mcp`

`@stone-js/mcp-dev` adds one command, `stone mcp`, that serves your coding agent the framework's
knowledge, a read-only view of this app and the tools you declare.

```bash
npx stone mcp --init
```

That writes (or merges into) `.mcp.json` an entry that runs `npx stone mcp`, without touching your
other servers. **You never start `stone mcp` yourself.** It speaks MCP over stdio: your agent reads
`.mcp.json`, spawns the process and talks to it through its standard input and output. Restart your
agent session after the first `--init`.

Name your assistant and the same command also installs its skills and a context file:

```bash
npx stone mcp --init --claude     # also --cursor, --codex, --copilot, --gemini, --antigravity, --agents, --all
npx stone mcp --init --claude --dry-run   # prints what it would write, writes nothing
```

For Claude Code that creates `CLAUDE.md` (your modules, adapters and scripts, and the traps models
fall into with Stone.js, inside a block the command owns) and `.claude/skills/stone-js*`. Running it
again changes nothing, and what you wrote around the block stays yours.

The tools are read-only:

| Tools | Answer about |
|---|---|
| `stone_search`, `stone_concept`, `stone_modules`, `stone_best_practices`, `stone_gaps`, `stone_brief` | the framework. `stone_search` is a plain text match: a keyword such as `adapter` finds things, a whole question finds nothing |
| `stone_describes`, `stone_app`, `stone_routes`, `stone_commands`, `stone_adapters`, `stone_providers`, `stone_kernel`, `stone_key_routes`, `stone_config` | this app, with secret-looking config keys redacted |
| `stone_check` | what to change in this app: the same findings as `stone check` |
| `project_notes` | this project: your own tool, declared in `stone.config.mjs` |

### Run the app once, so it sees your app

The view of your app is a **snapshot**. When the app starts under `stone dev` (also `stone serve` and
`stone preview`) the build's plugin makes it write its resolved configuration to
`.stone/app-context.json`, and `stone mcp` reads that file **on every call**. No port, no extra route,
and nothing in a production build.

So run `npm run dev` once, and again after you change the app: the running MCP server picks the new
snapshot up without a restart. Until then `stone_describes` answers `"source": "console-boot"` and
says that the other answers describe the CLI's own boot, which has none of your routes. After it, it
answers `"source": "running-app"` and `stone_routes` lists `/tasks` and `/mcp`, one entry per method
and path.

`stone check` runs the same checks from your terminal without starting a server: each finding says
where it is, what to change and which documentation page to read (`--json` for a machine, `--strict`
to count warnings as errors; the exit code is 0, 1 on an error, 2 when it could not run).

### Your own tools

Project tools go in the file that already configures your build:

```js
// stone.config.mjs
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  mcpDev: {
    tools: [{ name: 'project_notes', description: '…', handler: () => ({ /* … */ }) }]
  }
})
```

They run inside the `stone mcp` process, not inside your app. A tool may take arguments: give it an
`inputSchema`, a Zod shape or a JSON Schema, and the agent is told the arguments and they are
validated before the handler runs.

### Agent Skills

The package also ships [Agent Skills](https://agentskills.io) (conventions, routing, adapters). The
tools say what your app declares, the skills say how to build in Stone.js. `--init` with an assistant
flag installs them (see above); without one, copy them yourself. For Claude Code:

```bash
mkdir -p .claude/skills
cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/
```

## The agent that uses your app: `/mcp`

`@Mcp()` in `app/Application.ts` adds one endpoint, `POST /mcp`, and changes nothing else. No route
becomes a tool until it says so: `GET /tasks` is `list-tasks` and `POST /tasks` is `create-task`
because of the `mcp` option in `app/TaskController.ts`. A tool call is dispatched to its route as a
request, so the domain rules are the same ones the REST route applies.

```bash
curl -s -X POST localhost:8080/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"create-task","arguments":{"title":"Asked by an agent"}}}'
```

A title the domain refuses reaches the agent as a result marked `isError` carrying the message
(`A task needs a title of 1 to 120 characters.`), not as a protocol error, so it can read it and try
again. The official MCP SDK's Streamable HTTP client connects to `http://localhost:8080/mcp`.

## Test

```bash
npm test
```

`stone test` runs Vitest with the decorator settings the framework needs. Nothing from `@stone-js/*` is
mocked:

- `tests/tasks.spec.ts`, `tests/store.spec.ts` and `tests/mcp-endpoint.spec.ts` boot the real app with
  `createTestApp()` and send it real events: status, body and headers, and the state that must survive
  from one event to the next.
- `tests/dev-mcp.spec.ts` starts `stone mcp` as a child process and drives it with the official MCP SDK
  client over stdio, the way an agent does. Its last group starts `stone dev` on a free port so the app
  publishes its snapshot for real, then stops it through its process group (macOS and Linux). It
  removes `.stone/app-context.json` when it runs.

`vite` is pinned to 6 in `devDependencies` on purpose. Vitest takes the newest Vite it allows, and
Vite 8 does not lower the 2023-11 decorators Stone.js uses: any test that imports a decorated class
fails with `SetupError: Class decorators must be used with the 2023-11 decorators proposal`. Keep the
pin until that changes.

## What this does not do

- **`stone mcp` reads your app, it never calls it.** It is development tooling and adds nothing to a
  production build.
- **The knowledge is a curated map, not the API reference.** For detail the agent still needs the docs,
  the skills and your code.
- **The view of your app is a snapshot,** as of the last start under `stone dev`. Redaction goes by key
  name: a password inside a URL under an ordinary key is not caught, and a route's own `auth` option
  reads `[redacted]` for the same reason.
- **`/mcp` has no authentication here.** Anyone who can reach the port can list the tools and call
  `create-task`, because no route declares a guard. Add `@stone-js/auth` and `auth: true` on the routes
  before you expose it: a tool behind `auth` is then listed only to a signed-in caller, and a call
  without a token is refused (see the article and the docs below).
- **The store is in memory** (see above).

## More

- [The MCP dev server](https://stonejs.dev/docs/extensions/mcp): tools, options and skills.
- [The MCP server](https://stonejs.dev/docs/extensions/mcp-server): tool derivation and the endpoint options.

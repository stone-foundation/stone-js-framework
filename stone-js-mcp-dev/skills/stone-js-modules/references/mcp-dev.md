# MCP dev server (`@stone-js/mcp-dev`)

`stone mcp` is a DEV-TIME command: a stdio MCP server that serves the framework's knowledge (concepts,
modules, best practices), introspects the app being built (routes, config, providers) and any tools of
your own, to a coding agent. It is NOT `@stone-js/mcp` (the runtime server that exposes the application's
own routes as tools, see `mcp.md`). The app never imports it and a production build carries none of it.

## Activate

There is NO decorator and NO blueprint for this module: it is a CLI plugin. Installing it is the activation:

```bash
npm i -D @stone-js/mcp-dev        # the @stone-js/cli discovers it from your devDependencies
npx stone mcp --init              # writes (or merges) .mcp.json so your agent spawns the server itself
```

The agent reads `.mcp.json`, spawns `stone mcp` as a child process and speaks JSON-RPC over its stdin/stdout.
Never start it by hand and wait for a connection: nothing connects. Restart the agent session after `--init`.
Configure it where the build is configured, `stone.config.mjs`, under `mcpDev` (the same key is read at `stone.builder.mcpDev`).
Any `@McpDev(...)` decorator you may read about does not exist.

## Example

A project tool, declared in `stone.config.mjs`. `inputSchema` is a Zod RAW SHAPE (an object of Zod types), and
the handler receives the agent's arguments, validated:

```js
import { z } from 'zod'
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  mcpDev: {
    name: 'notes-dev',
    instructions: 'Dev tools for the notes app.',
    tools: [
      {
        name: 'greet',
        description: 'Greet someone by name',
        inputSchema: { who: z.string().describe('Who to greet') },
        handler: ({ who }) => `hello ${who}`
      },
      {
        name: 'db_status',
        description: 'Report the state of the local database',
        handler: () => { throw new Error('the database is down') }
      }
    ]
  }
})
```

- Every tool call is logged on stderr (`→ greet({"who":"Ada"})`); `--quiet` (or `mcpDev.quiet`) silences it.
- A handler that throws answers a normal result with `isError: true` and `{ "error": "<message>" }`.
- Built-in tools: framework knowledge (`stone_search`, `stone_concept`, `stone_modules`, `stone_best_practices`, `stone_gaps`, `stone_brief`) and app introspection (`stone_app`, `stone_routes`, `stone_commands`, `stone_adapters`, `stone_providers`, `stone_kernel`, `stone_key_routes`, `stone_config`, `stone_describes`).
- The skills shipped in `node_modules/@stone-js/mcp-dev/skills` say HOW to build; the tools say what the app IS.

## Keys

| Key (`mcpDev.*` in `stone.config.mjs`) | Meaning |
|---|---|
| `name`, `version` | What the server calls itself (default name `stone-mcp-dev`). `stone mcp --name x` overrides the name. |
| `instructions` | Handed to the agent once. |
| `tools[]` | `{ name, description, inputSchema, handler }`, run in-process. |
| `quiet` | Silence the stderr activity log (`--quiet`). |
| `publishContext` | On a `dev`, `serve` or `preview` build, write the running app's resolved config to `.stone/app-context.json` so introspection describes the app you run. Default on outside production; `false` injects nothing (read from the source, not run here). |

## Pitfalls

- **Symptom:** the agent reports the server as failed, stdout is empty and stderr holds `Error: inputSchema must be a Zod schema or raw shape, received an unrecognized object`.
  **Cause:** `inputSchema` was written as JSON Schema (`{ type: 'object', properties }`).
  **Fix:** a raw shape: `{ who: z.string() }`.
- **Symptom:** a tool without `inputSchema` gets the SDK request context (`signal`, `requestId`, `sendNotification`...) as its argument and never the agent's arguments.
  **Cause:** with no schema the SDK passes its request context, not the arguments.
  **Fix:** declare `inputSchema` for every tool that reads arguments.
- **Symptom:** the agent's client reports a parse error on the first reply after a tool ran.
  **Cause:** a `console.log` in a handler writes a non-JSON line on stdout, the protocol channel.
  **Fix:** `console.error(...)` or `process.stderr.write(...)` in a handler.
- **Symptom:** `stone_routes`/`stone_config` describe a console application, not the one you run (`stone_describes` says `"source": "console-boot"` and "No running application has published its configuration").
  **Cause:** nothing published the resolved blueprint yet.
  **Fix:** run `stone dev` once (with `@stone-js/mcp-dev` in devDependencies and `publishContext` not `false`).
- **Symptom:** `npx stone mcp --init` answers "registered this server" and your own servers in `.mcp.json` are gone.
  **Cause:** a `.mcp.json` that is not valid JSON (a trailing comma, a comment) is replaced by a fresh file; a valid one is merged and never clobbered.
  **Fix:** keep `.mcp.json` valid JSON (commit it first, so the diff shows any loss).
- **Symptom:** the agent calls `greet` without `who` and gets `MCP error -32602: Input validation error: Invalid arguments for tool greet`.
  **Cause:** the arguments are validated against the Zod shape before the handler runs.
  **Fix:** none; the error is the contract working. Make the field `.optional()` if it is.

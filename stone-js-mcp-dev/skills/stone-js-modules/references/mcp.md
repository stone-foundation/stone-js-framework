# MCP server (`@stone-js/mcp`)

Runtime MCP server of the application: a route that says so becomes a tool an AI agent calls. It is NOT
`@stone-js/mcp-dev` (the dev-time `stone mcp` command that helps you BUILD the app, see `mcp-dev.md`).
Enabling it adds ONE route, `POST /mcp` (JSON-RPC over plain HTTP, no stream, no session, so it runs
on a Node server, a Lambda or the edge). A `tools/call` is a real request to the route, through the router chain
that guards it (rate limit, authentication, authorization, validation): the agent acts as the caller's principal.

## Activate

Decorator form (`@StoneApp` on the last line of the stack). The router is required:

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Mcp } from '@stone-js/mcp'

@Mcp({ instructions: 'Tools for managing notes. Read before you write.' })
@Routing()
@StoneApp({ name: 'notes' })
export class Application {}
```

Blueprint form, same module, same `stone.mcp` keys (JavaScript). A tool is declared by the route option `mcp`:

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { mcpBlueprint } from '@stone-js/mcp'

export const BlueprintApplication = defineStoneApp({ name: 'notes' }, [routerBlueprint, mcpBlueprint])

export const Greet = defineRoute((event) => ({ hello: event.getParam('who') }), {
  path: '/greet/:who',
  method: 'GET',
  mcp: { name: 'greet', description: 'Greet someone by name.' }
})

export const McpConfig = defineConfig((blueprint) => blueprint.set('stone.mcp.instructions', 'Greeting tools.'))
```

## Example

```ts
import { StoneApp } from '@stone-js/core'
import type { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'
import { Mcp, Tool } from '@stone-js/mcp'

export const notes: Array<{ id: string, text: string }> = [{ id: '1', text: 'first' }]

@Mcp({ instructions: 'Tools for managing notes. Read before you write.' })
@Routing()
@StoneApp({ name: 'notes' })
export class Application {}

@EventHandler('/notes')
export class NoteController {
  // Short form: the route names the tool; the description is the route's `contract` summary.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/', { mcp: 'list-notes', contract: { summary: 'List the notes.' } })
  list () { return notes }

  // Long form. `:id` becomes a required argument of the tool; `annotations` are hints for the agent.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/:id', { mcp: { name: 'get-note', description: 'Read one note by id.', annotations: { readOnlyHint: true } } })
  show (event: IncomingHttpEvent) {
    const note = notes.find((candidate) => candidate.id === event.getParam('id'))
    if (note === undefined) { throw new Error(`No note ${String(event.getParam('id'))}`) }
    return note
  }

  // The same declaration on the handler instead of the route (the route wins when both are present).
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Tool({ name: 'create-note', description: 'Create a note.', annotations: { destructiveHint: false } })
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  create (event: IncomingHttpEvent) {
    const note = { id: String(notes.length + 1), text: event.getBody<{ text: string }>({ text: '' }).text }
    notes.push(note)
    return note
  }

  // Not a tool: no `mcp`. Nothing becomes a tool until it says so.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/internal/count')
  count () { return notes.length }
}
```

An agent talks to `POST /mcp` in JSON-RPC 2.0. A call names the tool and gives its `arguments`:

```json
{ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "create-note", "arguments": { "text": "buy milk" } } }
```

- Reply: `{ "jsonrpc": "2.0", "id": 1, "result": { "content": [{ "type": "text", "text": "{\"id\":\"2\",\"text\":\"buy milk\"}" }] } }`. The handler's return value is serialised into `content[0].text`.
- Arguments are mapped like a request: path placeholders first, then the query string for `GET`/`DELETE`, the JSON body for `POST`/`PUT`/`PATCH`.
- `initialize` answers the server name (`stone.mcp.name`, else the app name), `version` (default `0.0.0`), `instructions` and the protocol version.
- A message without an `id` is a notification: the answer is an empty `202`.

## Keys

| Key (`stone.mcp.*`) | Default | Meaning |
|---|---|---|
| `path` | `/mcp` | Where the endpoint is served. |
| `name`, `version` | app name, `0.0.0` | What the server calls itself on `initialize`. |
| `instructions` | none | Sent once to the agent. |
| `requireDescription` | `false` | A tool with no description is exposed with a warning; `true` leaves it out. |
| `route` | `{}` | Options merged onto the endpoint's route: `auth`, `authz`, `rateLimit`, `middleware`. |

Tool declaration (`mcp` on a route, or `@Tool(...)`): a string (the name) or `{ name, description, inputSchema, outputSchema, annotations }`. Name: `mcp.name`, else the route `name`. Description: `mcp.description`, else the route's `contract` description or summary. The schema of the arguments: `mcp.inputSchema`, else derived from the route's `@Validate` schema (needs `@stone-js/openapi`), else from its path parameters (read from the source, not run here).

## Pitfalls

- **Symptom:** the agent gets a JSON-RPC error `-32602` `Unknown tool: create-note`.
  **Cause:** the route does not declare `mcp` (or `@Tool`), the tool has no name, or it has no description while `requireDescription` is on.
  **Fix:** declare it with a name (and a description).
- **Symptom:** a route declares `mcp: { description }` and is not a tool; the log holds `a route declares `mcp` but has no name`.
  **Cause:** a tool is called by name; the name is `mcp.name` or the route's `name`.
  **Fix:** `mcp: 'create-note'`, or name the route.
- **Symptom:** a tool works and the log warns `the tool 'x' has no description. An agent reading a bare name will guess what it does.`
  **Cause:** neither `mcp.description` nor a `contract` summary exists. Warnings are hidden at the default log level `error`.
  **Fix:** write a description; it matters most on the routes that write.
- **Symptom:** a failing route answers a normal JSON-RPC result with `isError: true` and the message as text, never a JSON-RPC error.
  **Cause:** by design: an agent reads the failure, explains it and tries something else.
  **Fix:** none; throw a clear message from the handler.
- **Symptom:** a `get-note` call without `id` reaches the handler, which answers `No note :id`.
  **Cause:** a missing path argument leaves its placeholder in the path, and `/notes/:id` matches the route pattern itself: the handler receives the literal `:id`.
  **Fix:** treat a param that starts with `:` as missing (or validate it) in the handler.

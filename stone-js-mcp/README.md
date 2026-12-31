# Stone.js - MCP

[![npm license](https://img.shields.io/npm/l/@stone-js/mcp)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/mcp)](https://www.npmjs.com/package/@stone-js/mcp)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/mcp)](https://www.npmjs.com/package/@stone-js/mcp)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

**MCP for Stone.js.** Your routes become tools an AI agent can call, through the chain that already
protects them.

**A tool is a route that said so.** Nothing is registered twice, nothing is described twice, and a
tool call is a real request: the rate limit, the authentication, the authorization and the
validation that guard the route are the ones that guard the tool.

---

## Installation

```bash
npm install @stone-js/mcp

# optional, to derive tool arguments from your validation schemas:
npm install @stone-js/openapi
```

> Peer dependencies: `@stone-js/core` and `@stone-js/http-core`. `@stone-js/openapi`,
> `@stone-js/auth` and `@stone-js/authz` are optional: the first reads your schemas, the other two
> are asked who may see a tool when you use them.

## Enable it

Declarative:

```ts
import { Mcp } from '@stone-js/mcp'
import { StoneApp } from '@stone-js/core'

@Mcp()
@Routing()
@StoneApp({ name: 'app' })
export class Application {}
```

Imperative, through `stone.mcp`:

```ts
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { mcpBlueprint } from '@stone-js/mcp'

export const App = defineStoneApp({ name: 'app' }, [mcpBlueprint])

export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.mcp', {
  instructions: 'Tools for managing notes. Read before you write.',
  route: { auth: true }
}))
```

Enabling the module adds one route, `/mcp`, and changes nothing else. No route becomes a tool until
it says so.

## Declare a tool

The short form names it:

```ts
@Post('/notes', { mcp: 'create-note' })
create (event: IncomingHttpEvent) { … }
```

The long form states what the short form would have to derive:

```ts
@Post('/notes', {
  mcp: {
    name: 'create-note',
    description: 'Create a note for the signed-in user.',
    annotations: { destructiveHint: false }
  }
})
```

On the handler instead, the same shape as `@Validate` and `@Returns`:

```ts
class NotesController {
  @Tool({ name: 'create-note', description: 'Create a note for the signed-in user.' })
  @Post('/notes')
  create (event: IncomingHttpEvent) { … }
}
```

Both are read. The route wins when both are present, because with a router in play a route is the
single description of itself.

## What is derived, and from where

| Field | Stated on the declaration | Otherwise derived from |
|---|---|---|
| `name` | `mcp: 'create-note'` or `mcp.name` | the route's `name` |
| `description` | `mcp.description` | the route's `contract` summary or description |
| `inputSchema` | `mcp.inputSchema` | what the route validates, converted, next to its path parameters; failing that, its path parameters alone |
| `outputSchema` | `mcp.outputSchema` | nothing. A shape nobody promised is not sent |

The arguments of a call travel the way the route reads them. Path parameters fill the path, and the
rest goes in the body for a `POST`, `PUT` or `PATCH` and in the query string for any other method.
A tool therefore announces its path parameters plus the fields of the schema the route validates for
that source: the `body` schema (a bare `validation: Schema` is the body), and, for a method without a
body, the `query` schema. A `params` schema refines the description of the path parameters. A `query`
schema on a method that carries a body is not announced, because the call has no way to put an
argument there.

```ts
// GET /orgs/:orgCode/report?currency=EUR  ->  the tool takes { orgCode, currency, period? }
{ path: '/orgs/:orgCode/report', method: 'GET', validation: { query: ReportQuery }, mcp: 'report' }
```

Every source is optional. An application with `openapi` and `validation` writes almost nothing. An
application with neither still gets working tools, built from what a route always has: a path, a
method, and its parameters. That degradation is the design, not a fallback.

A tool with no description is exposed and logged: an agent reading a bare name will guess, and it
guesses worst on the routes that write. Set `stone.mcp.requireDescription` to leave those out
instead.

## What `tools/list` shows

`tools/list` answers with the tools **the caller can reach**, not with every tool the application
declares. A tool's name, its description and the shape of its arguments are what its route keeps
from a caller it will not serve, so they are not handed to one.

The list is worked out by asking the guards the route already declares, on the caller's own
credentials, without running the handler:

| The route declares | Listed for |
|---|---|
| nothing | everybody |
| `auth: true`, or `@Protect()` | a signed-in caller |
| `auth: 'tasks:write'`, a scope | a caller who holds the scope |
| `authz: { action, subject }`, or `@Can(action, subject)`, an ability | a caller whose ability allows it |
| `authz: 'post.update'`, or `@Can('post.update')`, a policy, on a tool with no argument | a caller the policy accepts |
| the same policy, on a tool that takes arguments | everybody: a policy may read the arguments, so only the call can decide |

This narrows what is advertised and decides nothing about what is allowed. A call still goes
through the route's whole chain, and a tool that was not listed is refused exactly as it was before.

Some guards cannot be asked without the call, or without a side effect, so a tool behind them is
listed: a middleware you wrote, `rateLimit`, validation. To keep the whole catalogue from callers
who are not signed in, guard the endpoint itself (`stone.mcp.route`, below). To narrow the list on
anything else, give the `filter` option the last word:

```ts
blueprint.set('stone.mcp', {
  filter: (tool, route, event) => !tool.name.startsWith('admin-') || event.getMetadataValue<{ role?: string }>('auth')?.role === 'staff'
})
```

`filter` is handed the tool, its route and the request being answered, and it may return a promise.
It can only remove: answering `true` does not list a tool the caller cannot reach. A tool it removes
is unknown to `tools/call` as well.

## What happens on a call

```
tools/call  ->  a real request to the route  ->  rate limit -> auth -> authz -> validation -> handler
```

The caller's headers travel with it, so the bearer an agent was given is the bearer the route
authenticates. **An agent acts for someone, and that someone is the principal.** Nothing here
carries a permission model of its own: a second set of rules would be a second thing to keep in step
with the first.

A tool that fails answers a result with `isError`, not a protocol error. An agent reads it, explains
it and tries something else, which is what should happen when an authorization refuses.

What the result says depends on what failed. A refusal the route chose to show a client, an error
that carries a 4xx status (`ForbiddenError`, `NotFoundError`, `AuthenticationError`, a validation
error), keeps its message: it is what the HTTP endpoint of the same route answers. Anything else, a
plain `Error` or a status of 500 and above, is the application failing, and the caller is only told
`The tool failed.` The reason is written to the log, next to the tool's name, because the text of a
failure can name a host, a query or a credential, and the endpoint may be called by anybody.

## Protecting the endpoint

The endpoint is a route, so it is guarded like one:

```ts
blueprint.set('stone.mcp.route', {
  auth: true,
  rateLimit: { max: 60, window: 60, by: 'user' }
})
```

The endpoint is public by default, and that opens nothing a route did not already open: `/mcp` only
receives the message, and each tool call is dispatched as a real request to the route behind the tool,
through that route's own guard chain (`auth`, `authz`, `rateLimit`, validation). An anonymous caller
reaches what an anonymous caller reaches over HTTP, and `tools/list` leaves out the tools a caller could
not call. Guard the endpoint itself when the existence of the tool surface must not be public, or to
bound what an anonymous caller may ask for.

Two limits hold with nothing configured, because the endpoint is public until you guard it:

- **A batch holds at most 100 messages** (`stone.mcp.maxBatch`). A batch runs every message at once,
  so its size is how much work one anonymous request can ask for. A larger one is refused with `413`
  before any tool runs. `0` refuses batches altogether, `Infinity` lifts the limit.
- **A request from another origin is refused** (`stone.mcp.allowedOrigins`). A request that carries
  an `Origin` header comes from a browser page, and a page on another site must not be able to make a
  visitor's browser call your tools. It is refused with `403` unless the origin is listed. The site
  itself needs no entry: an `Origin` with the same host (and port) as the request is a page of your
  own application calling its own `/mcp`, so it passes. Agents and SDKs send no `Origin` and are not
  affected. The same-host rule trusts the host the request was made to, so set
  `stone.http.hosts.trusted` where the application can be reached under any name.

```ts
blueprint.set('stone.mcp.allowedOrigins', ['https://app.example'])
```

## Configuration

| Key | Meaning |
|---|---|
| `path` | Where the endpoint is served. Defaults to `/mcp`. |
| `name` / `version` | What the server calls itself during `initialize`. |
| `instructions` | Handed to the agent once, alongside the tool list. |
| `requireDescription` | Leave out a tool with no description. Defaults to `false`. |
| `maxBatch` | How many messages one request may carry as a batch. Defaults to `100`. `0` refuses batches, `Infinity` lifts the limit. |
| `allowedOrigins` | The browser origins that may call the endpoint, one string or a list (`'*'` accepts any). Defaults to none: a request with an `Origin` that is not listed, and whose host is not the host of the request, is refused with `403`. |
| `route` | Anything to put on the endpoint's route: `auth`, `authz`, `rateLimit`, `middleware`. |
| `filter` | `(tool, route, event) => boolean`, or a promise of one. The last word on which tools are listed, for what a declaration cannot know, such as who is asking. It can only remove. |

## Why there is no stream

An MCP server over HTTP is one POST endpoint: the client posts JSON-RPC, the server answers JSON,
the connection closes. A stream is only needed for what a server sends unprompted, progress on a
long tool or a server-initiated sampling request, and an API exposing its own routes sends none of
them.

That is why this runs unchanged on a long-lived Node server, on a Lambda, or at the edge. There is
nothing to keep open, and no session to hold.

## Documentation

See the [official documentation](https://stonejs.dev/docs/extensions/mcp-server) for the full guide.

## License

[MIT](./LICENSE)

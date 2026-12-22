# OpenAPI (`@stone-js/openapi`)

The application publishes its own contract, derived from the router: `GET /openapi.json` (an OpenAPI
`3.0.3` document) and `GET /docs` (Swagger UI). Nothing is written twice: a route's path, method and path
parameters come from the routing table, the request body from `@Validate` (`@stone-js/validation`), the
response from the resource it returns (`@stone-js/resources`), and, read from the source and not run here, `security` from `@stone-js/auth` / `authz`.
What the router cannot know is added in the route's `contract` option.

## Activate

Decorator form (`@StoneApp` on the last line of the stack). The router is required: the contract is served by two routes and derived from the others.

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { OpenApi } from '@stone-js/openapi'

@OpenApi({ info: { title: 'Tasks API', version: '1.0.0' } })
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

Blueprint form, same module, same `stone.openapi` keys (JavaScript). `defineRoute` declares a route with the `contract` option:

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { openApiBlueprint } from '@stone-js/openapi'

export const BlueprintApplication = defineStoneApp({ name: 'tasks' }, [routerBlueprint, openApiBlueprint])

export const Ping = defineRoute(() => 'pong', { path: '/ping', method: 'GET', contract: { summary: 'Ping' } })

export const OpenApiConfig = defineConfig((blueprint) => blueprint.set('stone.openapi', {
  info: { title: 'Tasks API', version: '1.0.0' },
  specPath: '/contract.json',
  docsPath: false
}))
```

## Example

```ts
import { z } from 'zod'
import { StoneApp } from '@stone-js/core'
import type { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'
import { Validate, Validation } from '@stone-js/validation'
import { OpenApi } from '@stone-js/openapi'

const NewTask = z.object({ title: z.string().min(1), done: z.boolean().optional() })

@OpenApi({ info: { title: 'Tasks API', version: '1.0.0' } })
@Validation()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}

@EventHandler('/tasks')
export class TaskController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/', { contract: { summary: 'List tasks', tags: ['tasks'], responses: { 200: { description: 'The tasks' } } } })
  list () { return [] }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/:id', { contract: { summary: 'One task' } })
  show (event: IncomingHttpEvent) { return { id: event.getParam('id') } }

  // The body schema is the one the validator enforces AND the one the document publishes.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Validate(NewTask)
  create (event: IncomingHttpEvent) { return event.getBody() }

  // `contract: false` keeps an internal endpoint out of the document.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/health', { contract: false })
  health () { return 'ok' }
}
```

- The document lists EVERY other route, the two contract routes themselves and the `head` twin of each `get` included.
- `/tasks/:id` is published as `/tasks/{id}` with a `path` parameter.
- `servers` defaults to the host that answered (not a build-time value). Declare `servers: [{ url, description }]` to override.
- Types for a frontend: `@stone-js/openapi` ships a `@stone-js/cli` build plugin (auto-discovered through its `package.json`) that generates type declarations from the contract at build time. Read from its source, not run here.

## Keys

| Key (`stone.openapi.*`) | Default | Meaning |
|---|---|---|
| `info` | `{ title: 'API', version: '1.0.0' }` | Document metadata. |
| `specPath`, `docsPath` | `/openapi.json`, `/docs` | Where the JSON and the explorer are served; `docsPath: false` serves the JSON only. |
| `servers` | the host that answered | `[{ url, description }]`. |
| `securityScheme` | `bearerAuth` | Name of the scheme a protected route references. |
| `deriveFromRouter` | `true` | `false` documents only what `routes` lists. |
| `routes` | `[]` | Hand-written entries `{ path, method, openapi: { summary, request, responses } }`. |
| `document` | none | A finished document, served as is. |
| `swaggerUi` | `{}` | Explorer options. |

Route option `contract`: `{ summary, description, tags, request, responses, parameters, security }`, merged over what was derived (yours wins per field); `false` hides the route.

## Pitfalls

- **Symptom:** a hand-written entry in `stone.openapi.routes` with `contract: { summary }` documents nothing.
  **Cause:** the key is `contract` on a ROUTE but `openapi` in the `routes` list; an entry without `openapi` is skipped without a word.
  **Fix:** `routes: [{ path: '/a', method: 'get', openapi: { summary: 'A' } }]`.
- **Symptom:** a route that is not in the document.
  **Cause:** it declares `contract: false`.
  **Fix:** remove it, or describe it with a `contract`.
- **Symptom:** `/docs` answers 404.
  **Cause:** `docsPath: false` serves the JSON only (by design, for a private explorer).
  **Fix:** leave `docsPath` unset.
- **Symptom:** the document announces `"openapi": "3.0.3"` and a generator expects 3.1.
  **Cause:** the module emits 3.0.3 (the README says 3.1).
  **Fix:** target 3.0.3 in client generators.
- **Symptom:** `SetupError: No main event handler found.` as soon as the module is enabled.
  **Cause:** the contract is served through the router and nothing else handles events.
  **Fix:** add `@Routing()` (or `routerBlueprint`).
- **Symptom:** the `servers` entry is `http://localhost` behind a gateway.
  **Cause:** with no `servers`, the host that answered is advertised.
  **Fix:** declare `servers` with the public URL.
- **Symptom:** an endpoint is documented with an empty `200 OK` and the log holds `[@stone-js/openapi] <route>: resource not documented`.
  **Cause:** the route names a resource that is not registered, or whose `schema()` is async or throws; the gap is logged (`console.warn`) rather than served.
  **Fix:** register the resource, and return its schema synchronously.

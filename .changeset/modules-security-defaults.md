---
"@stone-js/resources": patch
"@stone-js/mcp": patch
"@stone-js/auth": patch
"@stone-js/authz": patch
"@stone-js/http-core": patch
"@stone-js/openapi": patch
---

fix(modules): safer defaults for resources, mcp, auth, authz and openapi

Eight defects found by the 0.9.0 audit, each shown by a request sent to a real application. Nothing exported is renamed, no existing configuration key changes, and two options are added, both optional.

**`@stone-js/resources`**

- `onViolation: 'warn'` published the model. It logged the breach and returned the raw data, so the one setting meant to trade integrity for availability sent every field the schema hides (`{"id":1,"passwordHash":"SECRET-HASH","internal":true}`). It now answers with what the schema declares of the data, at every depth, without the values that broke the contract, and the log line says so. A schema that does not say which fields it exposes (a union, a record, a dialect whose fields cannot be read) leaves nothing to answer with, and is refused as under `throw`.
- A handler that returned an error response on a `resource` route (`notFoundHttpResponse({ error })`) had the error body projected against the model schema and answered 500. A response with a status of 400 or more now goes out as the handler wrote it.

**`@stone-js/mcp`**

- A tool that failed answered an anonymous caller with the text of the exception (`password=hunter2` in a connection error). An error that carries a 4xx status keeps its message, because it is what the route's HTTP endpoint answers and an agent needs it to explain a refusal. Anything else answers `The tool failed.`, a failure that is not a protocol error answers `Internal error`, and the reason goes to the log next to the tool's name.
- A batch of 2000 calls in one request was run whole. `stone.mcp.maxBatch` (new, default `100`) bounds it, and a larger batch is refused with 413 before any tool runs. `0` refuses batches, `Infinity` lifts the limit.
- A request from a browser page on any site was served. `stone.mcp.allowedOrigins` (new, default none) lists the origins that may call the endpoint, and a request that carries an `Origin` header which is not listed is refused with 403. Agents and SDKs send no `Origin` and are not affected. `'*'` accepts any origin.

**`@stone-js/auth`**

- `auth` was not composable: `auth: true` on a route inside a group that said `auth: 'admin'` replaced the group's requirement, and a token holding only `read` reached it. The scopes of a route are now added to the group's (declared composable, like `authz`), and `true` is not asked for as a scope. A group written with `defineRoutes` or with `@Controller` behaves the same.
- A 401 had no `WWW-Authenticate` header. `AuthenticationError` carries `Bearer`.
- The kernel middleware read `event.getHeader` on every event, so a command or a queued job failed with `The error handler for TypeError is not provided`. An event that is not an HTTP request goes through.

**`@stone-js/authz`**

- The kernel middleware read `event.getUser` on every event and failed the same way for a command or a queued job. It lets such an event through.

**`@stone-js/http-core`**

- The `ForbiddenError` of CASL, re-exported by `@stone-js/authz`, declares no status, so the adapters that read the status off the error answered 500 where the Node error handler (which tells classes apart by name) answered 403. `errorStatusCode` reads the name too, for `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError` and `MethodNotAllowedError`.

**`@stone-js/openapi`**

- The `/docs` explorer loaded `swagger-ui-bundle.js` from `unpkg.com/swagger-ui-dist@5` with a floating major and no `integrity`. It now loads release 5.36.0 with the `sha384` digest of the script and of the stylesheet, and `crossorigin="anonymous"`. A `swaggerUi.version` of your own loads without a digest, as before.

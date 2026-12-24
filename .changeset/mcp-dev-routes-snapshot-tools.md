---
"@stone-js/mcp-dev": patch
---

fix(mcp-dev): `stone_routes` lists the routes of controllers, the snapshot keeps what a route declares, and a tool with a JSON Schema starts

An agent that asks `stone mcp` about an application was given an answer that looked complete and was not.

**Routes.** A route declared with `@Controller` and `@Get`, `@Post` and the other method decorators is stored as a group with children. `stone_routes` returned that tree as it was: the children had no handler (`unknown`), a path relative to their controller (`/tasks` instead of `/api/tasks`, the router prefix ignored), and the snapshot written by `stone dev` had replaced every child's methods, action, middleware and options with `[max-depth]`. `stone_app` counted route groups as routes.

- `stone_routes` now flattens definitions the way the router does and returns one entry per method and path: the full path (router prefix and controller path applied), the merged name, the handler as `Class@action`, the middleware of the router, the controller and the route in the order they run, and the route options (validation, rules, bindings and what other modules add). A route with several paths or methods is listed once for each. What could not be flattened (a group that contains itself, a nesting deeper than 64 groups) is listed as a note, never dropped.
- `stone_app` counts routes, not groups.
- Options named like a secret (`auth`, `authz`, `apiKey`, `token`, and so on) still show `[redacted]`, so a route's own `auth` option is not readable through the tools.

**Snapshot.** `.stone/app-context.json` was cut at a nesting depth of 6, which a controller's routes exceed. The cap is now 32 levels, 20 000 nodes per entry and 2 000 characters per string, circular references are marked instead of followed, and every cut is recorded under `truncated` in the snapshot and listed by `stone_describes`. Nothing is cut silently.

**Which application.** `stone_describes` called `stone_kernel`, `stone_commands`, `stone_adapters` and `stone_config` "accurate" when the answers came from a console boot, although the kernel's event handler and the adapters differ by platform. It now separates `platformIndependent` (`stone_routes`, `stone_providers`, `stone_key_routes`, which a console boot and a server boot answer identically) from `platformDependent` (each with the reason it differs). The tools also read the snapshot on every call, so a session that started before the first `stone dev` sees it without restarting `stone mcp`.

**Environment.** `stone_app.env` is the `stone.env` the application resolved, which is the framework default `production` unless the application or the CLI sets it, so it can disagree with `NODE_ENV` under `stone dev`. The snapshot now also records `nodeEnv`, the `NODE_ENV` of the process that wrote it, and `stone_app` shows both. Making `stone.env` follow `stone dev` is a change to the CLI, not to this package.

**Tools with arguments.** A tool declared in `stone.config.mjs` with an `inputSchema` written as JSON Schema stopped `stone mcp` before the handshake (the MCP SDK accepts only a Zod shape and threw while the server was being built), so the agent's client reported `Connection closed`. `inputSchema` may now be a Zod shape or a JSON Schema object, its arguments are announced to the client and validated before the handler runs, and a schema that is neither makes `stone mcp` fail with an error that names the tool.

**Knowledge base.** The text the agent reads was corrected against the code. It no longer advises keeping state in a module-level singleton or a shared scope (the framework keeps no state between events, and what must outlive one belongs to a store or driver the application chooses), no longer says never to enable `experimentalDecorators` (starters set it for typing while the runtime uses the 2023-11 semantics), lists every published package (20 were missing), and no longer reports notifications and rate limiting as planned gaps although both ship. A test compares the module list with the workspace and fails when a package is added without being listed or a gap names a package that ships.

The new tests boot a real application on the real kernel, publish its snapshot, and compare what the tools say with what the kernel answers. To run them, this package now has `@stone-js/http-core`, `@stone-js/node-cli-adapter`, `@stone-js/node-http-adapter`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

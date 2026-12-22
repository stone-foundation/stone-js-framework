---
"@stone-js/mcp": patch
---

fix(mcp): tools/list shows the tools the caller can reach

`tools/list` answered every caller with the whole catalogue: the name, the description and the input schema of every tool, including the ones behind `auth`, a scope, an ability or a policy. A tool call already went through the route's own chain, so the tool could not be used, but a caller who is not allowed to call a tool could still read what it is called, what it does and what data it takes. For an anonymous caller that is the shape of the whole service.

The list is now worked out for the caller who asks. For each tool, the guards its route already declares are asked on the caller's own credentials, on an event shaped like the tool's call, and the handler is never run:

- `auth: true` or `@Protect()`: listed for a signed-in caller. A scope (`auth: 'tasks:write'`) is listed for a caller who holds it.
- `authz` as an ability (`{ action, subject }` or `@Can(action, subject)`): listed for a caller whose ability allows it.
- `authz` as a policy, on a tool that takes no argument: listed for a caller the policy accepts. On a tool that takes arguments the policy may read them, so the tool stays listed and the call decides.

A guard that cannot be asked without the call or without a side effect leaves its tool listed: a middleware an application wrote, `rateLimit`, validation. A guard that fails instead of answering does the same. Hiding a tool by mistake is worse than listing it, because the call is guarded either way. `tools/call` is unchanged: a tool that was not listed is refused by its route exactly as before.

`stone.mcp.filter` is now called with the request being answered as a third argument, `filter(tool, route, event)`, and may return a promise. It runs after the default and can only remove more tools. An application whose existing `filter(tool, route)` ignores the third argument is unaffected.

Behaviour change: `tools/list` no longer returns tools the caller cannot reach. An application that relied on an anonymous `tools/list` showing everything should guard the endpoint (`stone.mcp.route`) or read the list as a signed-in caller. `@stone-js/auth` and `@stone-js/authz` are now optional peer dependencies, read when installed.

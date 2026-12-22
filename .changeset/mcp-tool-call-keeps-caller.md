---
"@stone-js/mcp": patch
---

fix(mcp): a tool call is made by the caller who made the request

A tool call reaches its route through `router.dispatch()` on a new event. That event carried the caller's headers and cookies, but not what the kernel had already established about them: who they are (`auth`), what they may do (`ability`), their locale and translator. The kernel's middleware does not run a second time on it, so the route saw nobody.

The effect depended on how the route is protected:

- A route that requires an authenticated caller (`auth: true`) or an ability (`authz`) refused a valid caller with "Authentication required.".
- A policy that decides by the caller's identity, for example one that refuses a suspended account whose token is still valid, had no identity to refuse. Over HTTP the route answered 403; through the MCP endpoint it was served.

The new event now carries the metadata and the user resolver of the request it stands for. A caller who is refused over HTTP is refused through MCP, and a valid caller is served.

An application that exposes tools through `@stone-js/mcp` and protects routes with `@stone-js/auth` or `@stone-js/authz` should update.

The new test boots a real application (the kernel, the router, `@stone-js/auth`, `@stone-js/authz` and the MCP module), signs two real tokens, and compares what the same route answers over HTTP and through the agent endpoint. To run it, this package now has `@stone-js/auth`, `@stone-js/authz` and `@stone-js/testing` as development dependencies.

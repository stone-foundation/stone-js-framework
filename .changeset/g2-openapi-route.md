---
"@stone-js/openapi": patch
"@stone-js/mcp": patch
---

feat(openapi,mcp): stone.openapi.route, and how the public routes are protected

The two contract routes had two keys (`specPath`, `docsPath`) and no way to put a guard on either, so an application that did not want its contract public had no option but to not use the module. They are now one key, `stone.openapi.route`, which takes the path of the JSON document, or `{ json, docs }`. Each of the two is a path, `false` (the route is not served) or an object with an optional `path` and any route option: `auth`, `authz`, `rateLimit`, `middleware`. The defaults are `/openapi.json` and `/docs`, and both stay public unless the application says otherwise, as before.

An application that turns the document off and serves the explorer has to say where the explorer finds it (`swaggerUi.specUrl`): it refuses to start otherwise, with an error that names the key. The documentation of `@stone-js/openapi` and of `@stone-js/mcp` now says who can read what: the contract is public by default, and each MCP tool goes through the guard chain of its own route.

### Breaking

- Before: `specPath: '/api.json'` and `docsPath: '/api-docs'` (or `docsPath: false`). After: `route: { json: '/api.json', docs: '/api-docs' }` (or `route: { docs: false }`), and `route: '/api.json'` when only the document moves. The old keys are not read.
- Before: no guard could be set on a contract route. After: `route: { json: { auth: true }, docs: { auth: true } }`.

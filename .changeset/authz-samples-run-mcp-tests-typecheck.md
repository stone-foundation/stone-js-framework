---
"@stone-js/authz": patch
"@stone-js/mcp": patch
---

fix(authz): the policy samples in the documentation run, and the tests of mcp type-check

The two policy samples in `@stone-js/authz` read the route parameter with `event.get('id')`. A policy runs as route middleware, before the router has bound the route's parameters, so that call throws (`Event is not bound`) and the request answers 500 for every caller, the author included. The samples now ask the router, `router.findParam(event, 'id')`. Three more samples were wrong in the same way: `@Policy` defined a method nothing calls (`update (user, post)`, where the framework calls `authorize (event)`), `@Authz` destructured the user that `resolveAbility` receives whole, and `constructor ({ authz })` named a service that is bound as `authorizer`. Each sample is now mounted on a real application and called by real requests.

Only documentation comments and tests change, so nothing behaves differently once installed. The tests of `@stone-js/mcp` also type-check now: `tsc --noEmit` over the package goes from 17 errors to none.

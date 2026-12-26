---
"@stone-js/authz": patch
---

fix(authz): the ability is built after authentication, whichever module is enabled first

`@stone-js/auth` and `@stone-js/authz` each add a middleware to the kernel pipeline, and both ran at the default priority, so they ran in the order the application enabled the modules in. The ability is built from the caller, which only `@stone-js/auth` establishes. With `@Auth` written above `@Authz`, or `authzBlueprint` listed before `authBlueprint`, the ability was built for an anonymous caller on every request. An administrator holding a valid token was refused with a `403`, as was everybody else, and nothing in the code said why: the same two decorators written in the other order worked.

The ability middleware now has a priority just above the default, so it always runs after authentication. Writing `@Auth` above or below `@Authz`, or listing the two blueprints in either order, no longer changes who is allowed in.

The other kernel middleware (CORS, locale, telemetry, your own) keep their place relative to authentication. One consequence: the ability is now built after the middleware that share the default priority, so a kernel middleware of your own that reads `event.getMetadataValue('ability')` must declare a priority above `10.1` (for example `priority: 11`) to see it.

The new test boots real applications (the kernel, the router, `@stone-js/auth` and `@stone-js/authz`) with the two modules enabled in both orders, by decorator and by blueprint, and sends the same request as an administrator, a reader and an anonymous caller. To run it, this package now has `@stone-js/auth` and `@stone-js/testing` as development dependencies.

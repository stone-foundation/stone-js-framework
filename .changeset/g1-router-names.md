---
"@stone-js/router": patch
"@stone-js/core": patch
---

refactor(router): fix the typos, drop what only tests used, and give each name one meaning

- `defineEventHandler` of the router is `defineRouteHandler`. The core has its own `defineEventHandler`, and two exports of the same name that do different things are one too many.
- The method decorator `@Page` and `PageOptions` of the router are removed. Nothing used them but tests; the real `@Page` (a React page component) lives in `@stone-js/use-react-core` and is untouched.
- `KeyRouterError` is merged into `KeyRoutingError`, which `KeyRouter` now throws with the same messages. Two classes for one failure is one too many.
- `DispacheClass`, `DispacherType` and `IDispacher` lose their typos.
- The router's `CommandOptions` is `RouterCommandOptions`, because `@stone-js/node-cli-adapter` exports a different `CommandOptions`.
- The class `MethodNotAllowedError` is `RouteMethodNotAllowedError`, because `@stone-js/http-core` exports an error of the same name. Its `name` stays `'MethodNotAllowedError'` on purpose: that is the key an error handler registers under and the name the HTTP layer maps to 405, so a handler or an error page written for it keeps working.
- `BindingKey` and `BindingValue` were declared again in the router, identical to the container's. The router imports them from `@stone-js/core`, which now re-exports `BindingKey` next to `BindingValue`.

### Breaking

- Before: `defineEventHandler` imported from `@stone-js/router`. After: `defineRouteHandler`.
- Before: `@Page(...)` and `PageOptions` from `@stone-js/router`. After: removed. Declare the route with `@Get`, `@Post`, ... or `defineRoutes`.
- Before: `new KeyRouterError(...)` or a handler registered for `KeyRouterError`. After: `KeyRoutingError`, same messages.
- Before: `DispacheClass`, `DispacherType`, `IDispacher`. After: `DispatchClass`, `DispatcherType`, `IDispatcher`.
- Before: `CommandOptions` imported from `@stone-js/router`. After: `RouterCommandOptions`.
- Before: `MethodNotAllowedError` imported from `@stone-js/router`. After: `RouteMethodNotAllowedError` (its `name` is still `'MethodNotAllowedError'`).
- Before: `BindingKey` and `BindingValue` imported from `@stone-js/router`. After: import them from `@stone-js/core`.

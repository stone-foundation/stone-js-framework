---
"@stone-js/router": patch
"@stone-js/node-cli-adapter": patch
---

fix(router, node-cli-adapter): the patterns the documentation teaches type-check

- `@stone-js/router`: a factory route handler, `({ tasks }) => () => tasks.list()`, is accepted by `defineRoutes`, `defineRoute` and `defineRouteHandler`, written in place or not, and one list of `defineRoutes` may hold function pairs and factory pairs together. The parameter of `FactoryEventHandler` is `any` (the router calls a factory with its container, whose bindings no type can name), and the factory overload of `defineRoutes` is tried first so that a factory written in place is not typed with the event. Types only: every handler that compiled before compiles now.
- `@stone-js/router`: the guards of `@stone-js/auth`, `@stone-js/authz` and `@stone-js/validation` (`requireAuth()`, `authorize(...)`, `validate(...)`) are accepted as the `middleware` and `excludeMiddleware` of a route written with `defineRoutes` or `defineRoute`, as they already were on a decorator: those two keys of `RouteDefinition` are typed for any event and any response. A value that is not a middleware is still refused.
- `@stone-js/node-cli-adapter`: the same for a command factory, `({ commandOutput }) => ...`: the parameter of `FactoryCommandHandler` is `any`, and the factory overload of `defineCommand` is tried first. Types only.

---
"@stone-js/router": patch
"@stone-js/node-cli-adapter": patch
---

fix(router, node-cli-adapter): a factory handler that destructures its bindings type-checks

- `@stone-js/router`: a factory route handler, `({ tasks }) => () => tasks.list()`, is accepted by `defineRoutes`, `defineRoute` and `defineRouteHandler`, written in place or not, and one list of `defineRoutes` may hold function pairs and factory pairs together. The parameter of `FactoryEventHandler` is `any` (the router calls a factory with its container, whose bindings no type can name), and the factory overload of `defineRoutes` is tried first so that a factory written in place is not typed with the event. Types only: every handler that compiled before compiles now.
- `@stone-js/node-cli-adapter`: the same for a command factory, `({ commandOutput }) => ...`: the parameter of `FactoryCommandHandler` is `any`, and the factory overload of `defineCommand` is tried first. Types only.

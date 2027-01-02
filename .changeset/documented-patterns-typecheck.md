---
"@stone-js/authz": patch
"@stone-js/config": patch
"@stone-js/router": patch
"@stone-js/node-cli-adapter": patch
---

fix(authz, config, router, node-cli-adapter): the patterns the documentation teaches type-check

- `@stone-js/router`: a factory route handler, `({ tasks }) => () => tasks.list()`, is accepted by `defineRoutes`, `defineRoute` and `defineRouteHandler`, written in place or not, and one list of `defineRoutes` may hold function pairs and factory pairs together. The parameter of `FactoryEventHandler` is `any` (the router calls a factory with its container, whose bindings no type can name), and the factory overload of `defineRoutes` is tried first so that a factory written in place is not typed with the event. Types only: every handler that compiled before compiles now.
- `@stone-js/router`: the guards of `@stone-js/auth`, `@stone-js/authz` and `@stone-js/validation` (`requireAuth()`, `authorize(...)`, `validate(...)`) are accepted as the `middleware` and `excludeMiddleware` of a route written with `defineRoutes` or `defineRoute`, as they already were on a decorator: those two keys of `RouteDefinition` are typed for any event and any response. A value that is not a middleware is still refused.
- `@stone-js/node-cli-adapter`: the same for a command factory, `({ commandOutput }) => ...`: the parameter of `FactoryCommandHandler` is `any`, and the factory overload of `defineCommand` is tried first. Types only.
- `@stone-js/config`: `set(key, value)` takes a function, or an object that holds one, whose parameters carry no annotation, as a JavaScript file writes it: `blueprint.set('stone.keyRouting.extractor', (event) => ...)`. A string key was read as an object with an index signature, which gave the value the type `string` before the value was looked at, so the only way through was a type argument (`set<unknown>(...)`), which a JavaScript file cannot write. A new overload takes a key and a value first; the former signature stays, so every call that compiled before compiles now, type argument included.
- `@stone-js/authz`: three types accept what the documentation shows. `subject('Task', task)` is a `Subject` (an object typed by an `interface` has no index signature, so it was refused by `Record<PropertyKey, unknown>`), a resolver typed on your own user, `(user?: User) => ...`, is an `AbilityResolver` (a function is contravariant in its parameters, and the parameter was `unknown`), and `definePolicy<IncomingHttpEvent>(...)` names the event a policy reads, as `IPolicy<IncomingHttpEvent>` does (no type argument is still the agnostic `IncomingEvent`). Types only: every call that compiled before compiles now.

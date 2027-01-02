---
"@stone-js/authz": patch
"@stone-js/config": patch
"@stone-js/router": patch
"@stone-js/node-cli-adapter": patch
---

fix(authz, config, router, node-cli-adapter): the patterns the documentation teaches type-check

- `@stone-js/router`: a factory route handler that destructures its bindings, `({ tasks }) => () => tasks.list()`, is accepted by `defineRoutes`, `defineRoute` and `defineRouteHandler` (written in place or not, and in one list with function handlers), and the guards of `@stone-js/auth`, `@stone-js/authz` and `@stone-js/validation` are accepted as the `middleware` and `excludeMiddleware` of a route, as they already were on a decorator. Types only: the parameter of `FactoryEventHandler` is `any`, the two keys of `RouteDefinition` are typed for any event and any response, and what compiled before compiles now.
- `@stone-js/node-cli-adapter`: a command factory that destructures its bindings, `({ commandOutput }) => ...`, is accepted by `defineCommand`, written in place or not. Types only: the parameter of `FactoryCommandHandler` is `any`, and what compiled before compiles now.
- `@stone-js/config`: `set(key, value)` takes a function value, or an object holding one, whose parameters carry no annotation, as a JavaScript file writes it (`blueprint.set('stone.keyRouting.extractor', (event) => ...)`), where it was refused as "not assignable to parameter of type 'string'". A new first overload takes a key and a value, and the former signature stays, so what compiled before compiles now, type argument included.
- `@stone-js/authz`: `subject('Task', task)` and any object typed by an `interface` is a `Subject`, a resolver typed on your own user, `(user?: User) => ...`, is an `AbilityResolver`, and `definePolicy<IncomingHttpEvent>(...)` names the event a policy reads, as `IPolicy<IncomingHttpEvent>` does (no type argument is still the agnostic `IncomingEvent`). Types only: what compiled before compiles now.

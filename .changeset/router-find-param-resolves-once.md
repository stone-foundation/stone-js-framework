---
"@stone-js/router": patch
---

fix(router): findParam reads a parameter and looks nothing up

`router.findParam(event, name)` is the one-call way to read a route parameter from any layer (a rate limiter keying on `orgCode`, a locale middleware reading `:lang`, a tenant guard). It was built on `getBoundRoute`, which binds the route fully, so reading a parameter of a route with a model binding (`bindings`) ran the model resolver: a read of the data store, for a read of the URL. The router then bound the route again at dispatch, so the resolver ran **twice** per request.

It also ran too early. Called from a route middleware that sits before the guard (authentication, authorization), the lookup happened before the guard had a say, which is the order the router otherwise keeps on purpose: models are resolved after the route middleware, so a caller a guard refuses causes no lookup. And it replaced the raw value of the bound parameter by its model for every middleware after the peek, where the router guarantees a route middleware reads the raw value.

`findParam` now answers the value the URI carried (or the declared default) and does nothing else. It resolves no model, stores nothing on the route, and reads the same whether it is called from a kernel middleware, from a route middleware before the guard or after it. The resolver runs once per request, at dispatch, after the route middleware, and the handler receives the model as before. A bound parameter (`:user`) reads as its raw string (`'42'`) from `findParam`, where it used to read as the model: a caller that needs the model reads it in the handler, or looks it up itself. A model that does not exist is still the dispatch's `RouteNotFoundError`, not the peek's.

`Router.getBoundRoute()` is the bound route by name and still resolves the models; its documentation now says that the router resolves them again at dispatch, and points to `findParam` for reading a parameter. The new `Route.peekParams()` is the pure read `findParam` uses (it was a private helper of `captureParams`).

The new tests dispatch through the real router, the real pipeline and the real HTTP event, with a resolver that logs its lookups next to the guard: a peek before the guard, after it and before routing, the raw value under a parameter's name and its alias, the next middleware still reading the raw value, one lookup however many peeks, one per request on a router that serves several, and the fallbacks (optional parameter, declared default, no route, no such parameter).

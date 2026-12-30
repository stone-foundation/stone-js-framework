---
"@stone-js/router": patch
---

fix(router): a route middleware reads the parameters of its own request

The router bound a route to its event only after the route's middleware had run. A middleware that read a parameter through the event (`event.get('id')`, `event.getParam('id')`, `event.params`) therefore hit a route that was "not bound" yet, and the first request to the route answered `RouterError: Event is not bound`. Every request after the first was worse: the route object is shared, so a middleware silently read the parameters of the request before. Anything that validates, authorizes or rate-limits on a route parameter, or on a field `event.get()` finds behind one, was exposed to both.

The router now hands the route the raw parameters, URL and query of the event as soon as the route is resolved, before the route middleware run, so each request reads its own. The values are the strings the URI carried plus the declared defaults. Resolving a model binding (`bindings`) is still the step that comes after the middleware: it is a lookup, and a guard has to be able to refuse a caller before it happens. So inside a route middleware a bound parameter is its raw value, and the handler receives the model. A model that does not exist still answers a `RouteNotFoundError`.

`Route.bind()` is unchanged and still resolves the models. The new `Route.captureParams()` is the first half of it, called by the router. A listener on `RouteEvent.ROUTED` can read the parameters too.

The new tests dispatch through the real router, the real pipeline and the real HTTP event: parameters on the first and on following requests, a route parameter winning over a body field of the same name, several paths on one definition, the `HEAD` route derived from a `GET`, optional parameters and defaults, and model bindings (looked up once, after the middleware, never for a caller a middleware refuses).

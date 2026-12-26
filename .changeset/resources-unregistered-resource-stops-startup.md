---
"@stone-js/resources": patch
---

fix(resources): a route that names a resource nobody registered stops the application at startup

A route can name the resource that shapes its answer (`resource: 'user'`, or `@Returns('user')` on a handler method). The name is looked up in `stone.resources.registry` when a request reaches the route, and a name that was never registered was a `TypeError` at that moment. The application started, passed its health check, and answered 500 to the first caller of that route. A misspelt name (`usr`) was found in production, and the error did not say which route had asked for it.

Behaviour change (an application that was badly declared now refuses to start).

- When the application starts, every route that names a resource is checked against the registry. A name that is not registered raises a `SetupError` that names the route (`GET /users/:id`), where the name is written (the route option or the `@Returns` of its handler), the name that was asked for and the names that exist. A route inside a group is reported with its full path, and the single handler of an application that has no router is checked too. A resource given as an object or as a class is not a name and is not checked.
- The check runs once the whole configuration has been applied, `afterConfigure` included, so a name registered there is accepted. When the application declares live configurations (`@Configuration({ live: true })`, `stone.liveConfigurations`), which may register names for each event, the check leaves the first request to decide, as before. It is also skipped when `stone.router.skipMiddleware` is set, because nothing then reads the name.
- An application that registered a name from a place that runs after the check (a provider, a handler, a hook that runs per event) and that worked by accident will now be refused. Register the name in a module blueprint (`@ApiResource`), in `configure` or in `afterConfigure`. The request-time `TypeError` is unchanged and stays as a backstop.
- The module exports one new function, `refuseUnregisteredResources`, the hook that makes the check. It is registered by the module itself and needs no call from the application.

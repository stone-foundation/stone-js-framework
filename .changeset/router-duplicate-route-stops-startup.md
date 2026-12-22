---
"@stone-js/router": patch
---

fix(router): a route declared twice stops the application at startup, naming both declarations

Behaviour change (startup failure instead of an application that answers 500 to everything).

Two routes for the same method and path cannot both be held, and the router found out while it was built. The router is built for an event, when the first thing that event needs is the router, so the application started without a word. Then every event failed with a "Duplicate route" error wrapped in a container error that nothing printed, the routes declared once and the health check included. A single duplicate took the whole application down, and the first sign of it was a failing health check in production.

The router now checks its definitions once, when the application starts, with the rule it applies when it builds its routes. A duplicate stops the application with a `SetupError` that names both declarations (their names and their handlers) and the method and path they share. Every duplicate is reported, not only the first:

```
Duplicate route detected for "GET./reports". Two routes cannot share the same method and path: route "reports.index" (an anonymous function) and an unnamed route (Reports@list) both answer GET /reports. Declare it once, or give one of them another method or path.
```

The message of the error the router throws when it builds its routes is the same one, so a duplicate is named whichever way it is found.

What is a duplicate has not changed: the same method and the same path, whatever the domain, as the router has always refused. The same path under two methods, an explicit `HEAD` next to a `GET`, and routes under different prefixes are not duplicates. Only an application that was already answering every event with that error stops starting. The same check stops an application whose definition is not a valid route (no path, no handler), with the error the router would have thrown on its first event.

An application with a configuration marked `live` is left to the router: it rewrites the blueprint for each event, so what is known at startup is not a verdict.

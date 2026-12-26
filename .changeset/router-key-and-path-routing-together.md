---
"@stone-js/router": patch
---

fix(router): one application can route by path and by key, so an HTTP API and a realtime gateway share a codebase

`@KeyRouting()` (and `@RealtimeGateway`, `@KeyHandler`, `@BusListener`) and `@Routing()` both claimed the kernel event handler, so an application that declared both refused to start with `KeyRoutingError: @KeyRouting() and @Routing() are mutually exclusive`. A service with HTTP endpoints and a WebSocket gateway had to be cut into two applications that shared Redis.

They now work together. When both are enabled the kernel event handler is a composite that decides, event by event, and keeps nothing between two events:

- an event the key extractor finds a routing key on (`stone.keyRouting.source`, `stone.keyRouting.extractor`) goes to the key router, and only there. A key nobody routes is ignored, or a `KeyRoutingError` when `stone.keyRouting.strict` is set, exactly as in an application that only routes by key. It is never offered to the path routes.
- any other event (an HTTP request) goes to the path router, and only there. A path nobody routes is still a 404, a wrong method a 405.

Nothing is configured and nothing changes for an application that enables only one of the two. The path router is resolved when the first path event needs it, so a keyed event does not pay for building the path routes, and a bundle that only routes by key still leaves the path router out. This works whichever of the two is declared first, and the console router still wins in console mode.

An HTTP adapter next to `@KeyRouting()` without `@Routing()` still refuses to start, now with a message that says what to do: `stone.router` is also where the HTTP adapter puts its own router options, so the old message about two handlers was wrong for that case.

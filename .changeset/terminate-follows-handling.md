---
"@stone-js/core": patch
---

fix(core): onTerminate runs for an event whose response failed to build

An application learns that an event started on `onHandlingEvent` (a progress bar opens a counter on it) and that it is over on `onTerminate` (the bar closes it). The adapter ran `onTerminate` after the response had been built, outside any `finally` (`Adapter.buildRawResponse`). A response that failed to build, a view that throws while it renders in the browser or an `onBuildingRawResponse` hook that fails, left the event open: `onHandlingEvent` had fired and `onTerminate` never did, so the counter of that application never came back down.

`onTerminate` now runs whether or not the response could be built, and the failure that interrupted the build still reaches the caller (if `onTerminate` itself throws, its error is the one raised, as it already was after a successful build). The FaaS and WebSocket adapters answer a failed response by building a second one with the same handler, so that `onTerminate` also runs on their error path. The handler is told once per event: that second build does not run `onTerminate` again. An event that ends normally, and an event whose handler threw and was answered by an error handler, run `onTerminate` once, as before.

What changes for an application: a hook registered on `onTerminate` (or a handler method `onTerminate`) can now run for an event whose response failed to render. A hook that assumed a rendered response on `onTerminate` should not rely on it. `onTerminate` without `onHandlingEvent` stays what it was: the event that failed before the handler was entered is terminated too, so that logs are flushed and connections closed.

The new tests drive a real kernel and a real adapter: a response that throws while rendering, a hook that fails before the raw response is built, a normal event, a handler that throws, and the FaaS pattern that builds a second response (one `onTerminate`, not two).

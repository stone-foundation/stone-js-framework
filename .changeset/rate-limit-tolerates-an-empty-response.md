---
"@stone-js/rate-limit": patch
---

fix(rate-limit): a route with a budget answers an empty response like a route without one

A handler with nothing to say returns `undefined` or `null`, and the platform resolves that to an empty `200`. On a route that carried a `rateLimit` budget the same handler answered `500`. The route middleware wraps the handler, so it receives the value the handler returned, before the kernel has turned it into a response. When it went to publish the `RateLimit-*` headers it read `setHeader` from that value, and reading a property of `undefined` or `null` throws. The request had been counted and was within its budget, and the caller still got an error.

The budget headers are now published only on an answer that can carry them. An answer that cannot, an empty one included, goes through exactly as it came, with the same status and body as the route without a budget. A response the handler built still receives `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` as before, and a caller past its budget still gets a `429` with `Retry-After`.

An application with a handler that returns nothing on a route that carries a budget should update.

The new test boots a real application (the Node HTTP platform, the router and this module), serves each kind of handler answer on a route with and without a budget, and compares the two. To run it, this package now has `@stone-js/node-http-adapter` and `@stone-js/testing` as development dependencies.

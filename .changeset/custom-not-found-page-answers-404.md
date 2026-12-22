---
"@stone-js/router": patch
"@stone-js/use-react": patch
---

fix(router): a custom not-found page answers 404, not 500

An application that declared an error page for `RouteNotFoundError` answered `500` to a URL nobody had declared. Without the page, the same request answered `404`.

The router's own error handler matches `RouteNotFoundError` by name and knows the answer is `404`. An error page is registered under the same name, so it replaces that handler, and the React error handler then reads the status off the error. `RouteNotFoundError` carried none, so it was taken for an internal error. A wrong method had the same effect: a page declared for `MethodNotAllowedError` answered `500` instead of `405`. Robots, caches and monitoring all read that status, and the body of the page said "not found" while the status said the server had failed.

`RouteNotFoundError` now declares `statusCode = 404` and `MethodNotAllowedError` declares `statusCode = 405`, the way `AuthorizationError` declares `403` and a rate limiter's error declares `429`. A handler that reads the status off the error, the React one included, now answers what the router's own handler does. The declaration is a `number`, so a subclass can still stand for another status.

Nothing else changes. An error with no status is still a `500`, an error that declares one still answers it, and a page that sets its own status with `@PageStatus` still wins.

The new test boots a real server-rendered application (the kernel, the router, the Node HTTP platform and the React error pages), asks for an unknown URL and for a wrong method, and checks both the status and the body the custom page rendered. To run it, `@stone-js/use-react` now has `@stone-js/testing` and `@stone-js/node-http-adapter` as development dependencies.

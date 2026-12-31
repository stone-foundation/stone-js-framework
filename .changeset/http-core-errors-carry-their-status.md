---
"@stone-js/http-core": patch
---

fix(http-core): throwing an HTTP error from a server-rendered application answers its status, not 500

In an application that uses `@stone-js/use-react`, `throw new NotFoundError(...)` from a page or a handler answered `500`, with a custom error page or without one. The same was true of `BadRequestError`, `UnauthorizedError`, `ForbiddenError` and `MethodNotAllowedError`. An application without React answered `404`, `400`, `401`, `403` and `405`, as it should.

The HTTP error handler of this package tells these classes apart by their name. A server-rendered application replaces it, and the React error handler that takes its place reads the status off the error. These classes carried none, so every one of them was taken for an internal error. The status code of the response said the server had failed, while the page said the thing was not found. Robots, caches and monitoring read that status.

Each of the five classes now declares its own status, `400`, `401`, `403`, `404` and `405`, the way `HttpError` carries the one it is built with, `AuthorizationError` declares `403` and a rate limiter's error declares `429`. A handler that reads the status off the error, the React one included, answers what the default HTTP handler already did. The declaration is a `number`, so a subclass can still stand for another status. An error of your own that extends one of them under a name of its own, which the default HTTP handler could not match by name and answered `500`, now answers the status of its parent.

Nothing else changes. `InternalServerError`, `CookieError` and a plain `RuntimeError` are still `500`, an `HttpError` still answers the status it was built with, an error that declares its own status still answers it, and a page that sets its own status with `@PageStatus` still wins. This builds on the router change that gave `RouteNotFoundError` and `MethodNotAllowedError` of the router the same declaration.

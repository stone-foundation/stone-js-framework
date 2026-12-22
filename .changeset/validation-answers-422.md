---
"@stone-js/validation": patch
---

fix(validation): a failed validation answers 422, not 500

Behaviour change: an HTTP application that has no error handler of its own for `ValidationError` now answers `422 Unprocessable Entity` where it used to answer `500 Internal Server Error`.

`ValidationError` declared no status, so the HTTP error handler could not tell it from a bug: a request with an invalid body was reported as a server failure, logged as one, and invited the caller to retry an input that was never going to be accepted. The README, the documentation and the blog starters all say `422`, and that is what a client expects from a refused input. `AuthorizationError` already declares `403` the same way.

`ValidationError` now carries `statusCode = 422`. The package stays agnostic: it declares a number and imports no HTTP vocabulary. An application that registers an `@ErrorHandler` for `ValidationError`, as the blog starters do, is unaffected: a handler of the application wins over the default.

The default body is the error message only (`{ "error": "The given data failed validation." }` for a client that asks for JSON). The field errors stay on `error.issues` and `error.toIssuesRecord()`, so an application that wants them in the body keeps its own handler, which is now the place to change the format rather than the place that supplies the status.

The new test boots a real application (the kernel, the router, the HTTP error handler and the validation module) and sends an invalid body, once with no error handler of the application and once with one. To run it, this package now has `@stone-js/http-core`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

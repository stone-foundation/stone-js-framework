---
"@stone-js/use-react": patch
---

fix(use-react): a client that asks for JSON keeps the JSON of its errors

In an application that mixes `@UseReact()` with controllers, every 4xx and 5xx response was replaced by the HTML error page, whatever the request asked for. A controller's 422 listing the invalid fields, a JSON 404 or a 500 the controller chose to report all reached an API client as an HTML document: the status survived, the explanation did not. The blog starter "isomorphic-validation" shows it as soon as `@UseReact()` and a page are added to it: `POST /tasks` with `{"title":5}` and `accept: application/json` answered `422 text/html` instead of the JSON its error handler built.

The error page now replaces an error response only for a client that wants a page. Does the client want JSON? In order: an `Accept` header that prefers JSON to HTML says yes, one that prefers HTML says no, and when it states no preference (no header, or `*/*`) a request that sends a JSON body or is an XMLHttpRequest says yes. A browser navigation, a crawler and a bare `curl` state no JSON preference and still get the HTML error page, as before.

For a client that wants JSON:

- The body a controller or an error handler produced is left as it is: the 422 of a validation error handler, a JSON 404, a 500 the controller reported.
- An error that nothing handled used to become the HTML page. It becomes `{ "error": "Internal Server Error" }` with the status the error handler chose. A client error that declares its own message keeps it (`409`, "That title is already taken."), and a server error never says more than "Internal Server Error", because a message can name a host or a table. The error is still logged, with its stack.
- A failing `@Page` route is answered the same way. Nothing about the route makes HTML the better answer for a client that asked for JSON, and nothing in the browser or the hydration code sends such a request. A page that renders still answers HTML, since a page has no other representation.

Errors raised at the adapter, before the kernel runs (a body that is not valid JSON, for example), are answered the same way by the change that follows this one.

The new tests boot a real mixed application with `createTestApp()` (the starter's controller, `@Validation()` and `ValidationError` handler, plus `@UseReact()` and two pages) and check status, `content-type` and body for a JSON client, a browser, a client with no preference and an XMLHttpRequest. To run them, this package now has `@stone-js/testing`, `@stone-js/validation`, `@stone-js/node-http-adapter` and `zod` as development dependencies, and its type check and test runner use the same decorator settings as a starter.

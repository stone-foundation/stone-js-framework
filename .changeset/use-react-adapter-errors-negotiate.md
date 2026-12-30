---
"@stone-js/use-react": patch
---

fix(use-react): an error raised at the adapter is answered by what the request asked for, with its own status

In an application that mixes `@UseReact()` with controllers, an error raised before the kernel is reached (a body that is not valid JSON, a body over the limit, an encoding the adapter cannot read, an error thrown by an adapter middleware) was answered by the adapter error handler `@UseReact()` registers, and it got two things wrong. It always rendered the HTML error page, so an API client sending `{bad` with `accept: application/json` got `500 text/html`. And it read the status from `error.statusCode` only, while the Node adapter puts the status of a body error on the cause (`error.cause.status`), so a 400 or a 413 became a 500. An application without `@UseReact()` answers 400 for the same request.

The handler now decides the way the server's response hook does, with the same rule (one function, kept with the server code and not exported). A client that prefers JSON, or that states no preference and sends a JSON body or is an XMLHttpRequest, gets `{ "error": ... }`. A browser, a crawler and a bare `curl` still get the error page. A client error keeps its message ("Failed to parse the request body: ..."), and a server error never says more than "Internal Server Error", because a message can name a host or a table. The error is still logged, with its stack.

The status is read where the platform adapters read it: `error.cause.status`, `error.cause.statusCode`, then `error.statusCode`, else 500. A number that is not an error status (200, 302, 1000) is no longer passed to the platform.

Both error paths, this handler and the server's response hook, now add `Vary: Accept` to an error response whose representation depended on `Accept`, next to what the response already varies on, so a cache cannot hand one client's JSON to a browser asking for the same URL. A page that renders, a successful answer and an error answered without reading the request are left alone. When `Accept` states no preference the rule also reads `Content-Type` and `X-Requested-With`, and `Vary` lists `Accept` only.

The new tests boot the fixture mixed application on a real `node:http` server and send raw requests (malformed body, oversized body, unsupported `Content-Encoding`, an adapter middleware that throws), then check status, `content-type`, `Vary` and body for each kind of client.

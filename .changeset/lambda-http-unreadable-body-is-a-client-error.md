---
"@stone-js/aws-lambda-http-adapter": patch
---

fix(aws-lambda-http-adapter): an unreadable or oversized request body is a client error, not a 500

A request with `Content-Type: application/json` and a body that is not valid JSON (a truncated payload, a body sent with single quotes, plain text) was answered `500 Internal Server Error`. The client made the mistake, and the response told it, and every monitor watching for 5xx, that the server had failed. A body larger than `stone.http.body.limit` (`100kb` by default) had the same fate.

The body middleware did throw an error for both, but the error carried no status, and the error handler falls back to 500 when it finds none. The Node HTTP adapter answers `400` for an invalid JSON body and `413` for an oversized one, because its parser's errors carry their status; the Lambda adapter now says the same:

| The request | Before | Now |
| --- | --- | --- |
| A JSON body that is not valid JSON | `500 Internal Server Error` | `400 Bad Request` |
| A body larger than `stone.http.body.limit` | `500 Internal Server Error` | `413 Payload Too Large` |

In both cases the handler does not run, as before, and the failure is still logged. The error is still an `AwsLambdaHttpAdapterError` with the same message, so an error handler registered for it keeps working; it now carries a `statusCode`.

What changes for an application: a client that sends an unreadable or oversized body gets a 4xx, and a dashboard that counted those requests as server errors stops counting them. An application with a custom error handler for `AwsLambdaHttpAdapterError` that assumed a 500 for these two cases should read `error.statusCode`. The README documents both statuses.

The new tests send real API Gateway events (HTTP API and REST API payloads, plain and base64 bodies) to a real application on the real adapter, kernel and body parser, and compare what the client receives.

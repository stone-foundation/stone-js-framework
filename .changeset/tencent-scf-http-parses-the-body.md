---
"@stone-js/tencent-scf-http-adapter": patch
---

fix(tencent-scf-http-adapter): parse the request body by default, and answer an unreadable or oversized body with 400 and 413

A POST with a valid JSON body reached the handler of a Tencent SCF HTTP function with `event.body` equal to `{}`. The body middleware was exported by the package but absent from the adapter's default middleware, so the body was dropped without an error anywhere, while the same application received it on the Node HTTP adapter and on the AWS Lambda HTTP adapter (which already include it). Only `event.metadata.rawBody` carried the payload.

The adapter now includes the body middleware by default, as the Node and Lambda adapters do. JSON becomes the parsed value, `application/x-www-form-urlencoded` a `URLSearchParams`, text a string, and binary (base64 encoded by the gateway) a `Buffer`. A request without a body is unchanged, and a multipart upload is still left alone.

With the middleware active, a body the client sent that cannot be read was answered `500 Internal Server Error`, which told the client, and every monitor watching for 5xx, that the server had failed. The error the middleware throws carried no status, and the error handler falls back to 500 when it finds none. The adapter now says what the Node HTTP adapter and the Lambda adapter say:

| The request | Now |
| --- | --- |
| A JSON body that is not valid JSON | `400 Bad Request` |
| A body larger than `stone.http.body.limit` (`100kb` by default) | `413 Payload Too Large` |

In both cases the handler does not run and the failure is logged. The error is still a `TencentScfHttpAdapterError` with the same message, so an error handler registered for it keeps working; it now carries a `statusCode`.

What changes for an application: `event.body` is now filled for POST, PUT and PATCH requests where it used to be `{}` (an application that read `event.metadata.rawBody` as a workaround keeps working, the property is unchanged), and a client that sends an unreadable or oversized body gets a 4xx. The README documents the body types and both statuses.

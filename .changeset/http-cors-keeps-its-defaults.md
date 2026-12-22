---
"@stone-js/http-core": patch
---

fix(http-core): a CORS policy keeps its defaults, and a preflight is answered as a preflight

Behaviour change: four things answered differently on a real preflight than the documentation, the starters and the `@Cors` decorator say. They share one cause, and measuring them on a real Node server showed it: the defaults of the policy lived in the HTTP blueprint, where a `set` replaces them and an adapter blueprint merges them again over what `@Cors` declared, and the answer to a preflight was the handler's own prepared response with a new status.

- **`allowedHeaders` given as a string was ignored.** `allowedHeaders: 'Content-Type, Authorization'` was not read, and the headers the browser asked for were echoed back instead. A string of comma-separated names and an array now answer the same (`Access-Control-Allow-Headers: Content-Type,Authorization`). Nothing configured, or an empty string, still echoes the request's headers.
- **`blueprint.set('stone.http.cors', { ... })` lost the defaults.** The form that the `CorsBlueprint` comment and the imperative starter recommend replaced the whole bucket, so a preflight carried `Access-Control-Max-Age: undefined`. The defaults now apply when the policy is read, to every key the application leaves out, however it wrote the policy: `maxAge` 86400, `successStatus` 204, no credentials, and `methods` left to `*`. `maxAge: null` sends no `Access-Control-Max-Age`, and no header is ever sent with the value `undefined` or `null`. The `cors` bucket is no longer part of `httpCoreBlueprint`, which is why `blueprint.get('stone.http.cors')` is now only what the application set.
- **`@Cors` below `@NodeHttp` lost `maxAge`, `preflightStop`, `credentials` and `successStatus`.** A decorator stack is merged bottom-up, and the adapter's blueprint, which spreads `httpCoreBlueprint`, put its own defaults on top of what `@Cors` had declared. With the defaults gone from the blueprint, the order of the two decorators no longer matters.
- **A preflight answered by `preflightStop` kept the handler's headers.** It carried the `Content-Type` and the `ETag` of a body it no longer had, and with a `successStatus` other than 204 the handler's body followed `Content-Length: 0` onto the wire, which a client reads as a protocol error. The answer is now the status and the CORS headers: no body, no `Content-Type`, no `ETag`, and no `Content-Length` on a 204 or a 304 (`Content-Length: 0` on any other status).

Where a policy set as one object used to answer `Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE` for `methods` left out, it now answers `*`, as the same policy written key by key always did.

The new tests send a real `OPTIONS` request to a real Node HTTP server, booted through the kernel and the adapter, and read the exact headers back. Eighteen of them fail on the previous sources.

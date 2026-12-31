---
"@stone-js/http-core": patch
"@stone-js/router": patch
"@stone-js/node-http-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/fetch-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
---

fix(http-core): a request keeps the host it was sent to, signed cookies are not read unsigned, and a client mistake is not logged as a server error

Eight defects of the HTTP request and its answer, fixed together because they share the code that builds the request.

**The request line no longer replaces the host (Node, Lambda, Tencent SCF, Cloud Functions, Alibaba FC).** The adapters built the URL with `new URL(requestTarget, 'https://<host>')`. A target such as `GET //evil.example/x`, `GET /\evil.example/x` or `GET http://evil.example/x` is read by a URL parser as a host, so `event.url`, `event.host` and the path became the attacker's: the list `stone.http.hosts.trusted` was checked against the `Host` header and then bypassed, and domain routes (sub-domains) matched the host the client wrote in the request line. The URL is now built once, by `resolveRequestUrl` in `@stone-js/http-core`: the host is the checked `Host` header, the request line only gives the path and the query, and a target that names another origin, another scheme or credentials is a `400` with an `info` line. An absolute form that names the host of the request is still served as its path. Visible change: a path that starts with `//` or `/\` is a `400`.

**A request with no `Host` is no longer served from the host `undefined`.** It is a `400`, except for HTTP/1.0 on Node (a health check may omit it), which uses the address the server listens on (still a `400` when `stone.http.hosts.trusted` does not list it), and for an API Gateway event that carries `requestContext.domainName`, which is used.

**The port is kept.** `Host: localhost:8080` gave `event.url` `http://localhost/...` and an `event.host` without its port, so a domain route written with a port never matched. A port above 65535 is a `400`.

**Lambda and Tencent SCF now apply the method override as the Node adapter does.** `$method$` was accepted from any method (a `GET` became a `DELETE`), in any value (`CONNECT`), and `stone.http.allowMethodOverride` was ignored. It now applies to a `POST` only, to `PUT`, `PATCH` or `DELETE`, in any case, from the `X-HTTP-Method-Override` header or the `$method$` field, and it applies only while `stone.http.allowMethodOverride` is `true` (the default is now `false`, see the config-keys changeset). Shared as `resolveHttpMethodOverride`.

**With `stone.http.cookie.secret`, an unsigned cookie is no longer accepted.** With a strong secret every cookie the server sets is signed, so a cookie of the request that is not signed was not set by the server, yet it was read as a plain value (a forged `session=admin`). It is now read as absent. A cookie with a wrong signature is still a `400`. Without a secret nothing changes. Visible change: once a secret is configured for the first time, cookies set earlier (and cookies set by the browser's own scripts) are not seen by the server.

**A 5xx answer no longer carries the text of the error.** An error that declared a 5xx status (an adapter error, a database driver message) was answered with its message in the body. The body is now the standard status text (`Bad Gateway`); the detail goes to the log. A 4xx keeps its message.

**A 4xx is no longer logged as an error.** An invalid JSON body, a refused host, a 404 or a 405 wrote an `error` line with a stack, and for invalid JSON the cause held the body the client sent (a password typed in a JSON body ended up in the logs). A 4xx is now one `info` line with the message and nothing else, on every HTTP adapter and in the router; the message of an invalid JSON body gives the position of the mistake, never the text. The default level is `error`, so a 4xx no longer shows on the console by default. A 5xx keeps the `error` line with its stack. On Cloud Functions, a body the application asked the adapter to read (`MetaBodyEventMiddleware`) that is not JSON is a `400` and one beyond the limit a `413`: both were a `500`.

**`stone.http.json` is read by `JsonResponse` and `JsonpResponse`.** `escape`, `spaces` and `replacer` were honoured by every response except these two, so a JSON response did not escape `<`, `>` and `&` when asked to.

**Static files with a space or an accent in their name are served.** `event.pathname` stays percent-encoded, and the middleware joined it to the root as it was: `/my%20file.txt` looked for a file with a `%20` in its name. The path is now decoded once; `..`, null bytes and dotfiles are refused after decoding, and a path that cannot be decoded goes on to the next middleware.

New in the public API of `@stone-js/http-core`: `resolveRequestUrl` and `resolveHttpMethodOverride`.

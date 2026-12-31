# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 9a6cf27: fix(adapters): each platform adapter now behaves on its platform as the Node adapter does

  Ten defects found by running real requests through every adapter, each fixed with a behavioural test that fails on the previous code.

  **Fetch adapter, 204 and 304 answered 500.** `new Response(body, { status: 204 })` throws for any body, and the adapter always passed one (an empty string). Every `DELETE` that answered `204` and every conditional `GET` that answered `304` became a `500`. A `204`, `205` or `304` now carries no body.

  **`BinaryFileResponse` answered an empty 200 on Fetch, Azure and Alibaba.** Their response middleware serialized the response object (`JSON.stringify`), so the file was never read. They now send the file: as a stream on Fetch and Azure, and as a `Buffer` on Alibaba, whose `send` takes bytes only.

  **`RawHttpResponseOptions.stream` could not be reached.** A handler that returned a Node `Readable` or a Web `ReadableStream` had it serialized to JSON. A stream is now sent as it is produced on Node, GCP and Fetch: `application/octet-stream` unless the handler set a type, no `Content-Length` or `ETag`, the source released when the client goes away, and a failure in the middle cuts the connection (the status line is already sent) instead of writing a second response. Platforms that cannot stream (AWS Lambda, Tencent SCF, Alibaba FC `send`) are unchanged.

  **Node, a failing or hanging `onStop` hook blocked SIGTERM.** The grace period only started after the hooks. It now starts first, so the process exits after `shutdownGracePeriod` whatever a hook does; a hook that throws is logged and the following hooks still run; a second signal during the shutdown is ignored.

  **AWS Lambda and Tencent SCF, repeated request headers were truncated.** With API Gateway v1 or an ALB, `multiValueHeaders` carries every value and `headers` only the last one, so two `Cookie` entries or a repeated header lost all but one. Both are read now (cookies joined with `; `, other headers with `, `). Writing several `Set-Cookie` already worked and is covered by a test.

  **AWS Lambda and Tencent SCF, a multipart body with no parser answered 200 with `{}`.** The upload vanished without a word. It is now a `415` whose log line names `MetaFilesEventMiddleware` and `stone.http.files.upload.limits`; the 413 for a body beyond `stone.http.body.limit` now also logs the info line that says which key to raise. Both error handlers answer an error that is flagged `expose` with its message, as the Node adapter does.

  **Node CLI adapter, `--version` printed `0.8.0`.** The default was a number written in the adapter. It is now the `version` of the nearest `package.json` above the entry script (symlinks are followed), or `unknown`. `stone.adapter.version` still wins.

  **Edge adapter, a start-up that failed was cached forever.** `serveFetch` kept the rejected boot promise, so one failed cold start made every later request fail until the instance was recycled. A failed boot is forgotten and the next request boots again; a successful boot is still kept and concurrent requests share it.

  **Fetch, Azure and Alibaba ignored `stone.http.body.limit`.** A 5 MB JSON was accepted and buffered. They now apply the key and its default (`100kb`) as the other HTTP adapters do: `413` before the handler runs, by `content-length` without reading, or as soon as the chunks read exceed the limit. A value that is not a size is an error rather than "no limit".

  `@stone-js/http-core` adds `StreamContent` and `isStreamContent` (stream detection shared by the response and the adapters), `webResponseBody` (the Web response body, for Fetch and Azure), `BodyLimitError` and `resolveBodyLimit` (the body limit), and `readRawBody` / `normalizeWebRequest` take an optional limit.

- 57a2979: fix(modules): no state kept between events, a declaration nothing reads is refused, and the limits left open are closed

  The follow-ups of the 0.9.0 audit. Each change below is covered by a test that runs the real kernel (or the real adapter on a real event), and was red before the change.

  **A module kept state in the process, and one event could use what another had booted.** The kernel and the container are built for each event, so a static field set by "the last event that booted" belongs to nobody. Removed: `EventBusManager.setInstance` and `getInstance`; `CacheManager.setInstance` and `getInstance`; `I18nManager.setInstance` and `getInstance` and the standalone `t()` helper; the static managers of `@stone-js/queue` (`QueueManager`, `JobRegistry`), `@stone-js/notifications` and `@stone-js/rate-limit`; `NativeRuntime.current` and `share` in `@stone-js/use-react-native`; `ReactRuntime.instance` and `UseReactServiceProvider.boot` in `@stone-js/use-react`. A manager lives in the container of its event and nowhere else. `@Snapshot` wrote the data one request loaded into the snapshot of another request running at the same time (a user's data rendered into another user's page); it now writes into the snapshot of its own event. `@Cacheable`, `@CacheEvict` and `@CachePut` wrote into the cache of whichever event booted last; they now use the cache of the event their service was built for. `@stone-js/service-container` adds `containerOf(instance)` for that (re-exported by `@stone-js/core`).

  **`@stone-js/realtime` keeps `RealtimeManager.setInstance` and `getInstance`.** The two WebSocket adapters read it because an adapter has no container of its own. This is recorded for after 1.0.0, not fixed.

  **A decorator that nothing reads is refused at start.** `@Protect`, `@Can`, `@Validate`, `@Throttle` and `@Returns` are read by a route middleware. On the one handler of an application with no router nothing read them, and the application served the handler unguarded, unvalidated, unthrottled or unshaped. Each module now throws a `SetupError` that names the handler, the declaration and the router to enable.

  **A route and its handler both hold.** `ProtectRouteMiddleware` read `@Protect` of the handler only when the route declared no `auth`, so a controller under `auth: 'admin'` with `@Protect('write')` on a method asked for `admin` alone. The two now add up: the scopes are the union, and a bare `true` only says "signed in".

  **A signed upload says what it accepts.** A URL signed with no type and no size lets whoever holds it upload anything of any size until it expires. `temporaryUploadUrl()` now requires `contentType` and `contentLength` on the S3, Google Cloud Storage and Azure Blob drivers, and refuses a call without them with a `CloudFileError` that says what to declare. S3 signs both as before; Google Cloud Storage now signs the size as `x-goog-content-length-range` and returns that header; Azure cannot bind either in a SAS, so it requires them for a portable call and leaves the check to `stat()` after the upload.

  **`useOn()` of the router no longer writes into the Blueprint.** It added its middleware to the route definition objects, which every event of the process shares, so each event built its routes from the middleware of every event before it; and it found the route by name, which for a GET route is its HEAD twin, so the middleware never reached the GET route of the event that asked. It now attaches to every route that carries the name, on the router of the event.

  **An alias of an alias resolves.** `container.alias(a, b)` where `b` is itself an alias was accepted and the first `make()` failed. The final key is resolved where the alias is made, and a loop throws a `ContainerError`.

  **The telemetry exporter is flushed when the adapter stops.** `flush()` existed and nothing called it, so a buffering exporter lost what it held at shutdown. `@stone-js/telemetry` registers an `onStop` hook that flushes it, waits two seconds at most, and never fails the shutdown.

  **A `stone.http.body.limit` that is not a size is an error on every HTTP adapter.** Node, Lambda, Tencent SCF and Cloud Functions read `bytes.parse(value) ?? 100000`, so `'a lot'` became 100000 bytes without a word, while Fetch, Azure and Alibaba already raised a `SetupError`. All seven now answer `500` and the log names the key. On Cloud Functions the Functions Framework has read the body before the function runs, so the platform's limit is the one that applies, and the documentation now says so.

  **MCP.** A request whose `Origin` has the host and port of the request is the site calling its own endpoint: it passes without an entry in `stone.mcp.allowedOrigins`. The text of a failed tool stays generic for an unplanned error and is shown for an error that declares a client status; the `agent-superpowers` starter declares `statusCode = 422`.

  **Documentation.** A refused notification dispatch is `queued: false` with a failed outcome per channel (the page said `queued: true`); a secret hides every cookie that is not signed; a request line that names another origin is a `400`; the Fetch, Azure and Alibaba pages no longer say they apply no size limit, and say a multipart body is not parsed; the CLI reference says what `stone export` configs need to resolve.

  ## Breaking

  - `EventBusManager`, `CacheManager`, `I18nManager`. Before: `setInstance()` and `getInstance()` gave the manager of the last event that booted. After: ask the container, `constructor ({ eventBus })`, `container.make('eventBus')`, `constructor ({ i18n })`.
  - `t()` of `@stone-js/i18n`. Before: `t('key')` read the process-wide manager. After: inject `{ i18n }` and call `this.i18n.forNamespace(ns).t('key')`, or use the translator of the event.
  - `translatorFor(event)`. Before: an event with no translator got the process manager. After: it throws an `I18nError` that names `SetLocaleMiddleware`; add the middleware.
  - `QueueManager`, `JobRegistry`, `NotificationManager`, `RateLimitManager`. Before: a static held the last manager built. After: the statics are gone; take the manager from the container.
  - `NativeRuntime.current` and `share()`, `ReactRuntime.instance`, `UseReactServiceProvider.boot`. Before: a process-wide runtime. After: gone; the runtime is in the container of the event.
  - `@Cacheable`, `@CacheEvict`, `@CachePut`, `@Snapshot`. Before: they used the cache or the runtime of the last event that booted, and `@Snapshot` answered `undefined` without running the method when there was none. After: they use the one of the container that built their service, and a service no container built simply runs.
  - `@Protect`, `@Can`, `@Validate`, `@Throttle`, `@Returns` on the one handler of an application with no router. Before: the application started and the declaration did nothing. After: it throws a `SetupError` at start; enable the router, or remove the declaration.
  - `@Protect` on a handler under a route that has `auth`. Before: the handler's scopes were ignored. After: the scopes of the two add up, so a handler that relied on its own scopes being ignored now needs what the route asks for as well.
  - `temporaryUploadUrl(path, options)`. Before: `contentType` and `contentLength` were optional and an upload URL could be signed with neither. After: both are required, and a call without them throws a `CloudFileError`; pass `{ contentType: 'image/png', contentLength: file.size }`. In `@stone-js/filesystem` the two fields of `TemporaryUploadUrlOptions` are now required, which is a compile error for a call that left them out.
  - Google Cloud Storage signed uploads. Before: the size was not signed. After: the URL signs `x-goog-content-length-range` and the headers returned with it must be sent by the client.
  - `router.useOn(name, middleware)`. Before: the middleware was added to the definitions of the Blueprint and could reach routes of later events. After: it is attached to the routes of the router that called it, every route carrying the name.
  - `container.alias(alias, target)`. Before: an alias of an alias was accepted and failed at the first `make()`. After: it resolves to the final key, and an alias that loops, or points at itself, throws a `ContainerError`.
  - `stone.http.body.limit` with a value that is not a size, on Node, Lambda, Tencent SCF and Cloud Functions. Before: the limit became `100000` bytes silently. After: every request answers `500` and the log names the key; write a number of bytes or a size such as `'2mb'`.
  - `stone.http.cookie.secret` set on an application that already has cookies. Before: a cookie that was not signed was read as a plain value. After: it reads as absent, including one set by client-side code and one set before the secret was enabled; read those in the browser, and expect users to sign in again once.
  - A request path that starts with `//` or `/\`. Before: it was read as a host. After: it is a `400` on every HTTP adapter, and no setting allows it.
  - `stone.http.allowMethodOverride`. Before: `true` by default. After: `false` by default (an opt-in), set it to `true` to keep the override of a form; the key is also now read by Lambda and Tencent SCF.
  - `getServerContent` of `@stone-js/use-react`. Before: it returned a string. After: it returns a `Promise<string>`; `await` it.

- 2680434: refactor(adapters): `*AdapterAdapterConfig` is `*AdapterEntryConfig`, and the API Gateway WebSocket adapter is `AwsApiGatewayWs*`

  Seventeen adapters exported an interface whose name repeated a word (`NodeHttpAdapterAdapterConfig`): it described one entry of `stone.adapters`, so it is now named for that. The WebSocket adapter for API Gateway is the only AWS adapter without the `Aws` prefix; it now has it, like `AwsLambdaAdapter` and `AwsLambdaHttpAdapter`.

  The WebSocket route-key constants `CONNECT`, `DISCONNECT` and `MESSAGE` were exported from the package with names too generic to say where they come from; they are prefixed.

  ### Breaking

  - Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
  - Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
  - Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a522a97: feat(http-core): one request body contract for every HTTP adapter

  The same request gave a different `event.body` on each platform: a form was nested on Node and flat elsewhere, a `+json` type was an object on one adapter and a string on another, a malformed JSON body answered `400` on Node and reached the handler as `{}` on Fetch, and Cloud Functions took whatever the Functions Framework had made of the body. The rule is now written once, in `@stone-js/http-core` (`requestBodyKind`, `parseRequestBody`), and the seven HTTP adapters read a body through it:

  | Content-Type                        | `event.body`                                                                                                                                                       |
  | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `application/json` and any `+json`  | the object or array. Invalid JSON, a scalar (`5`, `"text"`) or a key that would poison a prototype (`__proto__`) is a `400`, and the message never quotes the body |
  | `application/x-www-form-urlencoded` | a plain object, one key per field name; a name that comes twice gives an array; `__proto__` is dropped                                                             |
  | `text/*`                            | a string                                                                                                                                                           |
  | `application/octet-stream`          | the bytes                                                                                                                                                          |
  | anything else, or an empty body     | `{}`                                                                                                                                                               |

  A charset nothing can decode is a `415`, and a body beyond `stone.http.body.limit` is a `413`. `stone.http.body.defaultCharset` now applies when the request declares no charset (the charset was read as the fallback of nothing). A body that is not UTF-8 text is handed over as bytes rather than decoded wrongly.

  On Cloud Functions the adapter reads the bytes the Functions Framework kept on `rawBody`, with the same limit, and refuses a `multipart/form-data` body with a `415` unless `MetaFilesEventMiddleware` is registered, instead of handing the handler an empty object. Fetch, Azure and Alibaba have no upload parser: a multipart body stays `{}`, with the bytes on `event.metadata.rawBody`.

  ### Breaking

  - Before: on Node, and on Cloud Functions when it reads the stream, a urlencoded body was parsed by `qs`, so `user[name]=ada` gave `{ user: { name: 'ada' } }`. After: names are not paths, it gives `{ 'user[name]': 'ada' }`; send a nested shape as JSON.
  - Before: on AWS Lambda and Tencent SCF a urlencoded body was a `URLSearchParams` instance. After: a plain object (`event.getBody()` reads fields by name, and a repeated name gives an array).
  - Before: on Fetch, Azure and Alibaba a body that was not valid JSON reached the handler as `{}` with the text on `event.metadata.rawBody`, a JSON scalar was wrapped (`5` gave `{ value: 5 }`), a repeated form name kept its last value and a `text/*` body gave `{}`. After: a malformed body or a scalar is answered `400 Bad Request` before the handler runs, a repeated form name gives an array and `text/*` is the string.
  - Before: on Cloud Functions, whatever the Functions Framework made of the body was the body (a `+json` type was a string), a body above `stone.http.body.limit` was read whole, and a multipart body with no files middleware gave `{}`. After: the bytes the framework kept are read by the rule above, a body above the limit is a `413`, and a multipart body is a `415` that names `MetaFilesEventMiddleware`.
  - Before: `getCharset(...)` returned `undefined` for a `Content-Type` that names no charset, whatever fallback it was given. After: it returns the fallback, so `stone.http.body.defaultCharset` applies.

- a522a97: feat(telemetry,http-core,node-http-adapter): safer defaults for three keys

  **The telemetry service name is the application's.** `stone.telemetry.serviceName` fell back to a fixed word, so every application reported itself as `stone-app`. It now falls back to `stone.name`, and a name set on the telemetry key still wins.

  **The method override is opt-in.** A form that carries `$method$` (or a request with `X-HTTP-Method-Override`) could change the method of a request on Node, AWS Lambda, Tencent SCF and Cloud Functions, because `stone.http.allowMethodOverride` defaulted to `true`. It defaults to `false`: an application that serves HTML forms turns it on, and one that does not no longer has a way to turn a `POST` into a `DELETE` without having decided so.

  **A client error says which error it is.** The default JSON error body was `{ error }`. For a `4xx` it is now `{ error, code }` when the error carries a non-empty string `code` (`E_VALIDATION`, `E_AUTH_REQUIRED`, ...), so a client can branch on the code instead of parsing a message. The field is additive, and a `5xx` never exposes a code.

  ### Breaking

  - Before: `stone.http.allowMethodOverride` defaulted to `true`. After: it defaults to `false`; set `stone.http.allowMethodOverride: true` to keep honouring `$method$` and `X-HTTP-Method-Override`.
  - Before: `stone.telemetry.serviceName` defaulted to `stone-app`. After: it defaults to `stone.name`, so a dashboard that grouped on the old name has to follow the application name or set the key.

- b413515: fix(http-core): a request keeps the host it was sent to, signed cookies are not read unsigned, and a client mistake is not logged as a server error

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

- 3b3d83d: fix(aws-lambda-http-adapter): an unreadable or oversized request body is a client error, not a 500

  A request with `Content-Type: application/json` and a body that is not valid JSON (a truncated payload, a body sent with single quotes, plain text) was answered `500 Internal Server Error`. The client made the mistake, and the response told it, and every monitor watching for 5xx, that the server had failed. A body larger than `stone.http.body.limit` (`100kb` by default) had the same fate.

  The body middleware did throw an error for both, but the error carried no status, and the error handler falls back to 500 when it finds none. The Node HTTP adapter answers `400` for an invalid JSON body and `413` for an oversized one, because its parser's errors carry their status; the Lambda adapter now says the same:

  | The request                                | Before                      | Now                     |
  | ------------------------------------------ | --------------------------- | ----------------------- |
  | A JSON body that is not valid JSON         | `500 Internal Server Error` | `400 Bad Request`       |
  | A body larger than `stone.http.body.limit` | `500 Internal Server Error` | `413 Payload Too Large` |

  In both cases the handler does not run, as before, and the failure is still logged. The error is still an `AwsLambdaHttpAdapterError` with the same message, so an error handler registered for it keeps working; it now carries a `statusCode`.

  What changes for an application: a client that sends an unreadable or oversized body gets a 4xx, and a dashboard that counted those requests as server errors stops counting them. An application with a custom error handler for `AwsLambdaHttpAdapterError` that assumed a 500 for these two cases should read `error.statusCode`. The README documents both statuses.

  The new tests send real API Gateway events (HTTP API and REST API payloads, plain and base64 bodies) to a real application on the real adapter, kernel and body parser, and compare what the client receives.

- 84eec7c: fix(http): the status an adapter reads off an error is one rule, in http-core

  Every HTTP adapter's error handler carried its own copy of the statement that turns a failure into a status, and the copies had drifted: the Node HTTP and Google Cloud Functions handlers read only `error.cause.status` while the others also read `error.statusCode`. A rule copied seven times is a fix that has to be made seven times, and one copy is always forgotten.

  The rule now lives once, in `errorStatusCode(error, fallback = 500)` of `@stone-js/http-core`, and the Node HTTP, Google Cloud Functions, AWS Lambda, Tencent SCF, Azure Functions, Alibaba FC and Fetch error handlers all call it. The order is `error.statusCode`, then `error.cause.statusCode`, then `error.cause.status`, then the fallback.

  One answer changes, and only for a claim that was never a status an error can have. The helper believes an integer from 400 to 599 and skips anything else: a `statusCode` of `200` on a failure answered success, and a number outside 100 to 999 made the platform throw from inside the handler that exists to not throw. Such a place is now skipped and the next one is read, so an error that declares `200` and whose cause declares `413` answers 413, and a lone `200` answers 500. A typed error (`BadRequestError`, `HttpError`, an error from a body parser) keeps its status.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- 998a38c: fix(deps): the dependencies that shipped with known advisories are raised

  Advisories have been published against versions that the packages and the lockfiles pinned. The ones
  that reach an application or a developer's machine through a published package are fixed here.

  - **`@stone-js/cli`**: `simple-git` 3 to 4 (critical: the unsafe-operation guard did not block every
    way of running a command through Git configuration), `vite` to 6.4.6 (critical: the development
    server could be reached over the network and made to run code), `cross-spawn` to 7.1.1 and `glob`
    to 15. `simple-git` 4 no longer has a default export, so the CLI imports `{ simpleGit }`; the
    scaffolder is now tested against a real `git`, not a stub that would accept any export.
  - **`@stone-js/aws-lambda-http-adapter`, `gcp-cloud-functions-http-adapter`, `node-http-adapter`,
    `tencent-scf-http-adapter`**: `proxy-addr` to 2.0.8 (critical: an IPv4-mapped IPv6 address let a
    client spoof the address the application trusts).
  - **`@stone-js/use-react`**: `vite` 6.4.6, `browserslist` 4.28.7 and `glob` 15.
  - **`@stone-js/i18n`**: `i18next` 25 to 26.3.4 (prototype corruption in `deepExtend`) and `glob` 15.
    i18next 26 removed `initImmediate` and `showSupportNotice`; the manager asks for `initAsync: false`
    and no longer needs the notice option. The instance is still ready and silent when `create()`
    returns.
  - **`@stone-js/notifications`**: the development dependency moves to `nodemailer` 10.1.4. The peer
    range accepts `^9.1.1 || ^10.1.4`: nodemailer 10 needs Node 20, and the package still supports
    Node 18. The nodemailer 9 line has no fix for several advisories, so an application that can run
    Node 20 should use 10. The tests now talk to the real library over a socket.
  - **`@stone-js/mcp-dev`**: `@modelcontextprotocol/sdk` 1.32 (six advisories: tasks not tied to their
    session, an unbounded request, bearer tokens accepted from another issuer, credentials sent to an
    unverified server) and `zod` 4. A tool's `inputSchema` is typed `ZodRawShapeCompat`, so a shape
    written with Zod 3 or Zod 4 is accepted.
  - **`@stone-js/filesystem`**, **`@stone-js/create`**, **`@stone-js/use-react-native`**: `glob` 15 and
    `cross-spawn` 7.1.1.

  The test toolchain moves to Vitest 4, whose `tinypool` replaces a version with a critical
  prototype-pollution flaw. Transitive packages without a patched release in their own major are raised
  through `pnpm.overrides`.

  TypeDoc accepts TypeScript up to 6.0. The website and the scaffolder declared none, so pnpm installed
  the latest one for their peers, 7.0.2, and the website build failed on `ts.SyntaxKind`. Both now
  declare `^5.9.3`.

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/env@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19
  - @stone-js/env@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/env@0.8.18
  - @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/config@0.8.17
  - @stone-js/env@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [2c11b54]
  - @stone-js/http-core@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/env@0.8.16
  - @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/env@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/http-core@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/config@0.8.14
  - @stone-js/env@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/env@0.8.13
  - @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
  - @stone-js/http-core@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12
  - @stone-js/env@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11
  - @stone-js/env@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10
  - @stone-js/env@0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- cfb1482: fix(adapters): parse the request body by default

  Every HTTP adapter required adding **its own** `MetaBodyEventMiddleware`, two exports with the same name from two packages, both needed in a multi-platform app. Forget the Lambda one and the app worked locally, then received an empty body in production, with no error anywhere. Parsing the body of a POST is the default expectation, not an option.

  Both HTTP adapters now include it in their default middleware, and the starters drop the line they no longer need (multipart handling stays opt-in through `MetaFilesEventMiddleware`, which has real costs).

  **Safe for apps that already pass it**: the pipeline dedupes pipes by module identity, so a duplicate collapses to one execution rather than reading the request stream twice, which is asserted by a test.

  Also, on Lambda, `hasBody()` needs `content-length` or `transfer-encoding`. API Gateway sends one in practice, but a synthetic event or a hand-rolled invoker may not, and the payload would then vanish without a trace: it is now logged at debug level.

- Updated dependencies [97a6730]
- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [a24b0c3]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/env@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/env@0.8.8
- @stone-js/filesystem@0.8.8
- @stone-js/http-core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/env@0.8.7
- @stone-js/filesystem@0.8.7
- @stone-js/http-core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/env@0.8.6
- @stone-js/filesystem@0.8.6
- @stone-js/http-core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/env@0.8.5
- @stone-js/filesystem@0.8.5
- @stone-js/http-core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/env@0.8.4
- @stone-js/filesystem@0.8.4
- @stone-js/http-core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/env@0.8.3
- @stone-js/filesystem@0.8.3
- @stone-js/http-core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/http-core@0.8.2
  - @stone-js/config@0.8.2
  - @stone-js/env@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/http-core@0.8.1
  - @stone-js/config@0.8.1
  - @stone-js/env@0.8.1

All notable changes to the "Stone.js AWS Lambda Adapter" extension will be documented in this file.

## Unreleased

## [0.3.0](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/compare/v0.2.0...v0.3.0) (2026-03-18)

### Features

- **http:** support base64 decoding, urlencoded parsing, binary payloads and safe body parsing ([#45](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/issues/45)) ([cc09bf0](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/cc09bf04ebff951411131f481b6c65acd4a9f948))

## [0.2.0](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/compare/v0.1.0...v0.2.0) (2025-06-16)

### Features

- add browser-safe fallback entry with no-op modules for frontend compatibility ([#35](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/issues/35)) ([19e7c12](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/19e7c12c286ca56839ee3c8db6a2bcb02ad29f32))

## 0.1.0 (2025-06-14)

### Features

- implement aws adapters ([8695eb2](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/8695eb2c7960769d56015943ac0839e787f176d2))
- implement error handler and update lifecycle hooks ([b2e29f5](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/b2e29f567ac56717023f9597000ee3f0d0278093))
- major internal restructuring and cleanup ([#33](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/issues/33)) ([3591ac0](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/3591ac066e792bdd85878726d760597834445d68))

## 0.0.2 (2024-12-08)

### Features

- implement aws adapters ([8695eb2](https://github.com/stone-foundation/stone-js-aws-lambda-http-adapter/commit/8695eb2c7960769d56015943ac0839e787f176d2))

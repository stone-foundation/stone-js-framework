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

- e9335f1: fix(node-http-adapter,use-react): the address an application declares is the address that is bound, announced and crawled

  Reported on the website, whose server declares `@NodeHttp({ default: true, url: 'http://127.0.0.1:8080' })`: the address "is not taken into account". The declaration itself was honoured (a built server bound exactly `127.0.0.1`), so the report is not about the blueprint. It is about what happens around the bound address, and three places did not follow it.

  **`stone build --ssg` crawled `localhost` whatever the server declared.** The crawler took the port from the server's announcement and the host from `stone.adapter.url` in the CLI's own blueprint. The CLI never evaluates the application and its current adapter is the console one, so that value is always the default `http://localhost:8080`. A server bound to `127.0.0.1` was therefore crawled at `localhost:<port>`, which is `::1` first on an IPv6-first machine where nothing listens: the build failed with `fetch failed` against a healthy server. Measured on the website with `NODE_OPTIONS=--no-network-family-autoselection`, which removes the second chance on the other address family: `SSG failed to reach the SSR server at http://localhost:8123/blog`, and after the fix 138 routes pre-rendered against `127.0.0.1:8123`. The crawler now reads the whole announcement (scheme, host, port), through terminal colour codes, IPv6 brackets and a protocol-default port. The CLI default remains only as the fallback for a server that announces nothing.

  **An IPv6 address could not be declared.** `new URL('http://[::1]:8080').hostname` is `[::1]`, and the brackets went to `server.listen`, which asked `getaddrinfo` to resolve a host called `[::1]`: the application died at start with `ENOTFOUND`. The same brackets kept `[::]` from being recognised as "every interface". `HOST=::` and `HOST=::1` were read and silently changed nothing, because a URL's `hostname` setter ignores an unbracketed IPv6 address.

  **The announcement did not say where the server answers.** Port `0` ("any free port") was announced as `:0`. A server bound to `0.0.0.0` (what `PORT` alone selects) was announced as `localhost`, which is not reachable where `localhost` is `::1` first, since `0.0.0.0` answers IPv4 only: it now says `127.0.0.1`. And the scheme came from the URL rather than from `isSsl`, so a URL written `https:` on a plain server announced `https://`.

  Not changed, by design: `stone dev` and `stone preview` for a React application run Vite's own servers, not the Node adapter, so `url` does not apply to them. They are configured under `vite.server` and `vite.preview` in `stone.config.mjs`. The README of the adapter now says so, next to the rules for where the server listens (a declaration wins, `PORT` and `HOST` apply only to the default).

  Behavioural tests open real sockets (a declared IPv4 address, IPv6 literals, port 0, the wildcard, the scheme) and the crawl test runs a real server, a real child process and a real `fetch` with the second address family disabled. Each fails on the previous code.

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

- 262a188: fix(http): request limits are enforced, a multipart request is no longer dropped, and bad requests answer 4xx

  Behaviour change: configured request limits now apply, a multipart request that nothing parses answers `415`, and three errors answer 4xx instead of `500`.

  Four things were wrong with how an HTTP application received a request, and none of them said so.

  `stone.http.limits` did nothing. `RequestLimitsMiddleware` existed and was documented, but no blueprint registered it, so `maxHeaders` and `maxCookies` were never read and a request with a hundred cookies answered `200`. The HTTP blueprint now registers it first in `stone.kernel.middleware`, which every HTTP adapter starts from, and a request beyond a limit answers `431`. The defaults of the blueprint now apply: 100 headers and 50 cookies, `0` to disable a check. An event that is not an HTTP one passes through untouched, so an application that also runs a console adapter is not affected.

  A multipart request received by the Node HTTP adapter answered `200` with an empty body. Parsing it is opt-in through `MetaFilesEventMiddleware`, because a parsed file is written to a temporary file that stays on disk until the application moves or deletes it, and nothing removed it. The body middleware left the request alone and nothing else read it, so the upload was lost without a word. It is now refused with `415` and a message that names `MetaFilesEventMiddleware` and the limits to set. A request that something upstream has already read, an Express-style parser in `serverMiddleware` for instance, is left alone. Enabling the parser by default is not done in this change: it needs the temporary files cleaned up after the request first.

  An upload limit written as a string, `fileSize: '1kb'`, was not read and lifted the limit: the value the application wrote was handed to the parser as it was, and the parser takes only numbers. The same went for a count written as a string, as an environment variable provides it. Sizes are now read as a number of bytes or as `'1kb'`, `'2mb'`, `'1.5gb'` (any case, units `b`, `kb`, `mb`, `gb`), counts as numbers or numeric strings, and a value that cannot be read stops the Node HTTP adapter at startup with an error that names the key, instead of running without the limit. The AWS Lambda, GCP and Tencent adapters read the same limits through the same function. A form field longer than `fieldSize` is now refused, where it used to be silently truncated, and the defaults of the upload limits are written in the blueprint (`stone.http.files.upload.limits`).

  An untrusted host, a cookie whose signature does not verify, and an upload beyond a limit all answered `500`, which tells monitoring that the server failed when the client did something wrong. The Node HTTP adapter's error handler read the status only off the cause of an error. It now reads the status the error declares, the way `BadRequestError` does (declared by this change, as `statusCode = 400`), and `CookieError` carries an optional status that a forged signature sets to `400`. Answers: untrusted or invalid host `400`, forged cookie signature `400`, upload beyond a limit `413` (too many files, fields or parts included). Other cookie errors, such as signing with a weak secret, are still `500`.

  Two smaller fixes in the upload parser. The options it was given, the blueprint's own object, were rewritten in place on every call. And once an upload had failed, a file that arrived later in the same request was still written to disk and never removed, as was a file whose stream had not finished opening when the failure was seen.

  New exports: `resolveUploadLimits`, `MetaRequestLimitsMiddleware` and the `CookieErrorOptions` type.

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

- 9aa2f86: fix(http): a Host header that is not a host answers 400, not 500

  `Host: ex ample`, `Host: [`, `Host: a b:80`, an empty `Host` or `Host: evil.com/path` answered `500 Internal Server Error`. The request was refused for the right reason: `getHostname` of `@stone-js/http-core` already rejected them with a `BadRequestError`. The error reached the adapter's error handler without a status, so every one of them was taken for an internal error. No handler ran, and a client that sent something malformed was told the server had failed, which monitoring and retries read as an outage.

  `BadRequestError` now declares `statusCode = 400`, the same way `HttpError` carries its own status. The error handlers of the Node HTTP and the Google Cloud Functions adapters read it (they only read `error.cause.status` before, which is what a body that cannot be parsed carries, and still do). The AWS Lambda, Tencent SCF, Alibaba FC, Azure Functions and Fetch handlers already read `error.statusCode`, so a `BadRequestError` answers 400 there too.

  The Alibaba FC adapter put the `host` header into the URL as it came: `evil.com/path` became `evil.com`, `user@evil.com` kept its credentials, and `ex ample` threw a `TypeError`. It now applies the same check as the other HTTP adapters and refuses all of them with a 400.

  A valid Host is untouched: a name or an IPv4 address with or without a port, an IPv6 literal such as `[::1]:8080`, any letter case.

- e9335f1: fix(node-http-adapter,use-react): a declared url always wins, https means https, and a silent server can still be pre-rendered

  Three anomalies left over from the declared-address work, each reproduced against the previous code and each now pinned by a test that opens real sockets.

  **`PORT` overrode an explicit `url` that spelled the default.** The adapter told "declared" from "defaulted" by comparing the value with `http://localhost:8080`, so an application that wrote `url: 'http://localhost:8080'` said exactly what it meant and was overruled by `PORT` and `HOST` anyway. The default is no longer written in the blueprint: a `url` that is there is a declaration, whatever it spells, and the adapter resolves `http://localhost:8080` (and `PORT`, `HOST`) only when there is none. It holds on both paths (`@NodeHttp({ url })` and `blueprint.set('stone.adapter.url', ...)` in a configuration hook). The documented default does not change, and an application that declares nothing behaves as before: `PORT` alone still binds every interface. `url` is now typed optional on `NodeHttpAdapterAdapterConfig`, and `resolveListenUrl` takes `string | undefined` (`undefined` meaning nothing declared). A `url` written as `undefined` declares nothing, so `url: process.env.PUBLIC_URL` leaves the platform in charge where the variable is not set.

  **An `https` url without `isSsl` served plain HTTP, silently.** Whoever followed the URL got a protocol error from a server that looked healthy, with nothing in any log. When `isSsl` is not set, an `https` URL now makes the server TLS if `server` holds the material for it (`key` and `cert`, a `pfx`, a `SNICallback` or a `secureContext`). Without that material the server stays plain HTTP, as before, because the URL may be the public address of a server behind a proxy that terminates TLS, and it logs one warning at start saying so and how to get HTTPS. An explicit `isSsl: false` with an `https` URL logs the same warning, and an explicit `isSsl` still decides in both directions. The announcement keeps saying the scheme the server really speaks.

  **`printUrls: false` and `stone build --ssg`.** The adapter already kept its word when `printUrls` was `false` (a test now pins it). What broke was the build: it learns where to crawl from the announcement, so a silent application made it wait out its timeout and then crawl the CLI's own default `http://localhost:8080`, which is not where the application declared itself to be. The same happened to an application left at the default log level, which only shows errors, and so never printed the line at all. `stone build --ssg` now starts the server it crawls with `STONE_PRINT_URLS=true` in that process's environment, and the adapter writes the announcement to the standard output when it is asked that way, whatever `printUrls` and the log level say. Nothing else changes: the same application started any other way stays as silent as it was written. Checked end to end on a real application declaring `printUrls: false` and `url: 'http://127.0.0.1:0'` at the default log level: 307 ms, route pre-rendered against the address the server chose.

  Behaviour an existing application can notice, and it is only these: an application that writes `url: 'http://localhost:8080'` (or any `getString('BASE_URL', 'http://localhost:8080')` fallback) is no longer moved by `PORT` and `HOST`, which is the point of declaring it; an application that wrote an `https` URL, left `isSsl` unset and put a key and a certificate in `server` now serves HTTPS instead of ignoring them.

  Also in use-react, with no behaviour change: the lazy-pages generation asked the CLI whether the project is declarative once per export of every view, and each answer reads and parses the files of the application. The answer does not depend on the view or the export, so it is now asked once, and only when there is a view to read.

- 54929ef: refactor: one copy of each piece of plumbing that four packages exported (#245)

  Several helpers were copied word for word into more than one package, and each copy was public. A public copy is a promise made once per package: `resolveModuleDefault` was exported by `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` and `@stone-js/realtime`, identical down to the body, and the same fault in one would have had to be fixed in four.

  - `resolveModuleDefault` (the `mod.default ?? mod` that every lazy `import('ioredis')`, `import('ws')` and `import('js-yaml')` goes through) is exported once, by `@stone-js/core`. The four modules import it from there, which they already depend on.
  - The method override of `@stone-js/node-http-adapter` and `@stone-js/gcp-cloud-functions-http-adapter` applied the same rule as `resolveHttpMethodOverride` in `@stone-js/http-core`, which the Lambda and Tencent adapters already call. Both now read the three things the rule needs from a Node request and call it, so the rule is written once. Behaviour is unchanged.
  - `@stone-js/cli` no longer exports its own `getFileHash`, a copy of the one in `@stone-js/filesystem`, which it already imports from. (`dirPath` is not a copy: it resolves a path relative to the file it is written in, so each package needs its own.)
  - The request-normalising helpers of `@stone-js/alibaba-fc-http-adapter` keep their names, which they share with `@stone-js/http-core`'s, and cannot be shared: they read Alibaba FC's plain request object, `http-core`'s read a Web request. The file now says so, and that they are in the `[internal]` tier of the surface.

  Breaking: Before, `resolveModuleDefault` could be imported from `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` or `@stone-js/realtime`, and `getFileHash` from `@stone-js/cli`. After, import `resolveModuleDefault` from `@stone-js/core` and `getFileHash` from `@stone-js/filesystem`. Nothing documents these as public API.

- 84eec7c: fix(http): the status an adapter reads off an error is one rule, in http-core

  Every HTTP adapter's error handler carried its own copy of the statement that turns a failure into a status, and the copies had drifted: the Node HTTP and Google Cloud Functions handlers read only `error.cause.status` while the others also read `error.statusCode`. A rule copied seven times is a fix that has to be made seven times, and one copy is always forgotten.

  The rule now lives once, in `errorStatusCode(error, fallback = 500)` of `@stone-js/http-core`, and the Node HTTP, Google Cloud Functions, AWS Lambda, Tencent SCF, Azure Functions, Alibaba FC and Fetch error handlers all call it. The order is `error.statusCode`, then `error.cause.statusCode`, then `error.cause.status`, then the fallback.

  One answer changes, and only for a claim that was never a status an error can have. The helper believes an integer from 400 to 599 and skips anything else: a `statusCode` of `200` on a failure answered success, and a number outside 100 to 999 made the platform throw from inside the handler that exists to not throw. Such a place is now skipped and the next one is read, so an error that declares `200` and whose cause declares `413` answers 413, and a lone `200` answers 500. A typed error (`BadRequestError`, `HttpError`, an error from a body parser) keeps its status.

- c5e895c: feat(http): a refusal by a default request limit says which key raises it, and where it is documented

  The request limits are defaults (`stone.http.limits.maxHeaders` 100, `maxCookies` 50, `stone.http.files.upload.limits.*`, `stone.http.body.limit`, and multipart refused unless `MetaFilesEventMiddleware` is installed). A request they refuse used to be answered 431, 413 or 415 with a short message and nothing in the log that told the operator which setting to raise. Each refusal now writes one line at the `info` level: what was refused, the limit and its value, the exact key, how to raise it (`blueprint.set(...)`, with a value that is double the current one) and the address of the documentation (`https://stonejs.dev/docs/adapters/node-http#request-limits`). Nothing of the request (no header, no cookie, no value) is written, and a request that passes writes nothing. The default `stone.logger.level` is `error`, so these lines show once the application logs at `info`; the page says so.

  Node refuses a request with more than `maxHeadersCount` headers (or headers beyond `maxHeaderSize`) itself, before Stone.js sees it. With the defaults that is the case an application meets first, so the Node adapter now logs it too, through a `clientError` listener that answers exactly the bytes Node answers by default (431, 413, 408 or 400, nothing when the socket is gone or a response has begun). This refusal exists from Node 22.24.0, the floor of the framework.

  No default, status code or response body changes. `@stone-js/http-core` exports `UploadLimitError` (an `HttpError`, still named `HttpError` for the error handlers, which also says which upload limit was crossed), `refusalNotice` and `limitRefusalNotice`. `RequestLimitsMiddleware`, `BodyEventMiddleware` and `FilesEventMiddleware` now declare `logger` in their constructor argument: the kernel and the adapter already provide it, and a subclass with its own constructor passes it on to `super`.

  Also fixed: an upload that crossed a limit while a file was being written left an unhandled promise rejection (`ERR_STREAM_DESTROYED`) behind, from the cleanup of `getFilesUploads`. The cleanup now waits for the stream to close, the temporary files are still removed and the answer is still 413.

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

## 0.8.19

### Patch Changes

- 105116c: fix(node-http): the server listens where the platform told it to

  `process.env.PORT` was read nowhere in the framework, and the server bound the hostname of `stone.adapter.url`, whose default is `http://localhost:8080`. So a Stone.js application in a container listened on a port nothing forwarded to, **on an interface nothing outside the container can reach**, and answered no request at all while looking healthy in development. That is Cloud Run, Heroku, Render, Fly, App Runner and Railway, all of which assign a port through the environment and route traffic to it. The documented `Dockerfile` had the same problem.

  Three rules now, in this order:

  1. A `url` you declared wins, because an application that pinned one said what it meant.
  2. Left at the default, `HOST` and `PORT` from the environment are honoured.
  3. When the port comes from the environment without a `HOST`, the server binds **every interface** rather than loopback: a platform that assigns the port is going to reach the process from outside, where loopback answers nobody.

  Locally nothing assigns a port, so the default stays loopback and `stone dev` does not put a development server on the network without being asked.

  **The startup banner stopped lying, too.** Bound to loopback it advertised the machine's LAN address, which returns nothing: it sent whoever tried it looking for a firewall that was not there. The network line now appears only when the server is bound to every interface, and it is built from the interface rather than by substituting text into the configured URL, which produced the wildcard address as if it were reachable.

  Measured on a real built application before and after. Before: banner announcing `http://192.168.40.18:8080/`, `curl` on it answering nothing, `lsof` showing `127.0.0.1:8080` only. After, with `PORT=8123` as a platform injects it: `lsof` shows `*:8123`, loopback and LAN both answer `200`, and both banner lines are true. Without `PORT`: `127.0.0.1:8080`, and the banner prints the local line alone.

  Six tests pin the precedence, including the case where a declared URL must beat the environment. The documentation gains the rule, and its `Dockerfile` gains the `ENV PORT=8080` that makes the recipe work. The configuration table also stops advertising `host` and `port` keys, which never existed.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [2c11b54]
  - @stone-js/http-core@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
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

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
  - @stone-js/http-core@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [13cebd1]
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- 8760d1c: fix: a build that fails says so, and a shutdown that starts finishes

  Four silent failures, all of the same shape: something reported success, or reported nothing, while the process was in a state nobody asked for.

  - `stone build --ssg` wrote whatever a page answered, including an error body, and exited `0`. A pre-render is an HTTP request, so a page that throws answers 500, and that HTML was published as the page. The build now stops, names every page it could not render and what it answered, and writes nothing at all.
  - A failed CLI command resolved exit `1` and then hung forever: build tooling leaves handles behind, which is why a successful build already exits deliberately. The failing path now does the same, so CI sees the failure instead of a timeout.
  - SSG left its pre-render server behind when the app shut down gracefully, and the open pipes kept the CLI alive. It now waits for the child to go, and forces it when it does not.
  - `@stone-js/node-http-adapter` closed the server on `SIGINT`/`SIGTERM` and waited for every socket, so an idle keep-alive connection held the process open forever and an orchestrator had to hard-kill a container that promised to leave. Idle connections are closed at once, requests in flight get `shutdownGracePeriod` (10s by default), and the process exits either way.
  - `@stone-js/node-ws-adapter` could not stop while anyone was connected, which is a realtime server's normal state. Clients are now asked to leave with `1001 Going away` and dropped after the grace period.

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10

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
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/filesystem@0.8.8
- @stone-js/http-core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/filesystem@0.8.7
- @stone-js/http-core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/filesystem@0.8.6
- @stone-js/http-core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/filesystem@0.8.5
- @stone-js/http-core@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/filesystem@0.8.4
- @stone-js/http-core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/filesystem@0.8.3
- @stone-js/http-core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/http-core@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/http-core@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Node HTTP Adapter" extension will be documented in this file.

## Unreleased

## [0.2.1](https://github.com/stone-foundation/stone-js-node-http-adapter/compare/v0.2.0...v0.2.1) (2026-06-15)

### Miscellaneous Chores

- update Stone.js core deps ([#41](https://github.com/stone-foundation/stone-js-node-http-adapter/issues/41)) ([b5d98af](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/b5d98af18faf9d31192c4f4d5ed39006a9576fea))

## [0.2.0](https://github.com/stone-foundation/stone-js-node-http-adapter/compare/v0.1.0...v0.2.0) (2025-06-16)

### Features

- add browser-safe fallback entry with no-op modules for frontend compatibility ([#28](https://github.com/stone-foundation/stone-js-node-http-adapter/issues/28)) ([283561f](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/283561f29362028730f78fd875a92d4ecb3bf885))

## [0.1.0](https://github.com/stone-foundation/stone-js-node-http-adapter/compare/v0.0.22...v0.1.0) (2025-06-14)

### Features

- major internal restructuring and cleanup ([#26](https://github.com/stone-foundation/stone-js-node-http-adapter/issues/26)) ([212d5cf](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/212d5cf2d2a30d0b92bae3c6cbab5d343a9eec7e))

## [0.0.22](https://github.com/stone-foundation/stone-js-node-http-adapter/compare/v0.0.21...v0.0.22) (2025-01-06)

### Features

- implement error handler and update lifecycle hooks ([98d0ead](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/98d0eadf76b2b9d63c37e48bbb51cdef92f3d34a))

## [0.0.21](https://github.com/stone-foundation/stone-js-node-http-adapter/compare/v0.0.2...v0.0.21) (2024-12-08)

### Bug Fixes

- change the way error handler is resolved and improve dependencies ([9d070e3](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/9d070e3e3d9f25f224e17a2e0e7d20019f4bc062))

## 0.0.2 (2024-12-01)

### Miscellaneous Chores

- implement node http adapter ([9929d49](https://github.com/stone-foundation/stone-js-node-http-adapter/commit/9929d494d97af9b76f0eedfbba8a3119e7dc4922))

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

- e7be925: fix(use-react): the built server no longer serves its own bundle

  `stone build` writes the client and the server into the same `dist/` folder, and the built server serves that folder. So `/server.mjs`, the chunks it loads (`/assets/server-*.mjs`) and their source maps were downloadable from the application that runs them: the source of the routes, the validation and everything bundled with them, to anyone who asked.

  The server build names its output and writes nothing else, so the generated server entry now tells the static file middleware not to serve those names. It adds them to `stone.http.files.ignore` instead of setting it: a static root the application chooses with `stone.http.files.rootDir` still wins (and the bundle is still not served if the root is the project), and an `ignore` list of its own adds to ours. The build layout is unchanged, so `node dist/server.mjs`, Dockerfiles and `stone preview dist/server.mjs` keep working.

  In `@stone-js/http-core`, the static file middleware gains `stone.http.files.ignore`: paths or patterns (`*` within a path segment, `**` across segments), relative to the root unless absolute, compared case-insensitively against the file the request resolved to (so `/./server.mjs`, `/assets/../server.mjs` and `/SERVER.MJS` are the same file as `/server.mjs`). It also stops serving dotfiles (`.env`, `.git/`, `/.well-known/`), unless `stone.http.files.download.dotfiles` is `'allow'`. They were already refused by the response, but as a `500` that carried the headers of the file it refused (its name, its tag and its date). They are now a plain `404`.

  If you deploy today: a request for `/server.mjs`, `/assets/server-*.mjs` or any of their `.map` files is now a `404`, and so is any path with a segment that starts with a dot. Nothing else changes: the page, its stylesheet and script, the rest of `dist/` and your routes are served as before. Known limit: `/.well-known/` was not served before either (the response refuses dotfiles by default); to serve it set `stone.http.files.download` to `{ dotfiles: 'allow' }`.

  The new tests build a mixed application with the real `stone` binary, start the built server from the project root and from `dist/`, and request every file of `dist/` (the server's own, under other spellings of their paths, and the client's); the middleware's rules are tested on a real folder.

- c1b49e7: refactor(core): the kernel no longer knows a URL, and no longer names an event `request`

  Two words of a platform were left in the kernel, which is meant to know none: `urlFingerprint(method, url)` took a `URL`, and the kernel bound every incoming event twice, as `event` and as `request`. A command, a queue message and a scheduled tick are events, not requests, and none of them has a URL.

  - `urlFingerprint` is no longer exported by `@stone-js/core`. Its only two callers each build the same string themselves now, in `IncomingHttpEvent.fingerprint()` and `IncomingBrowserEvent.fingerprint()`: the method and the path with its query string, base64-encoded. The identity the generic `IncomingEvent.fingerprint()` builds is unchanged. The two platforms still cannot disagree about what identifies a page, which is what the shared function was for (a server render and its hydration keying on different strings made the page refetch what it had been sent): `@stone-js/testing` now builds a real HTTP event and a real browser event for the same page, for paths with a query string, accents and non-latin characters, and requires the two fingerprints to be equal.
  - The kernel binds the incoming event as `event` and nothing else. `container.make('request')` still works exactly as before in the contexts where the word is true: `@stone-js/http-core` registers `HttpRequestAliasHook` on `onEvent` in `httpCoreBlueprint`, which every HTTP adapter starts from, and the browser and React Native adapters register `BrowserRequestAliasHook` (new in `@stone-js/browser-core`). It is the same object as `event`, bound before any hook or middleware the application adds. In a context that is neither (a command line, a queue worker) `request` is no longer bound, and an application that asked for it there was asking for a word that was never true.

  `@stone-js/testing` gains a spec per case, on real applications booted through the full kernel: the alias in an HTTP application, ahead of the application's own `onEvent` hook, on every event and not the first; the alias in a browser application; and the absence of it where nothing registers it. Run against the previous kernel, the last one fails.

- 0bd2ce5: refactor(api): a name exported by a Stone.js package means one thing in the whole monorepo

  Ten names were exported by two or three packages with different meanings, or described something with the name of something else. Each now says what it is.

  - `@stone-js/openapi`: `HttpMethod` (lowercase `'get' | 'post' | ...`, the OpenAPI spelling) is `OpenApiHttpMethod`. `openapiCliPlugin` and `OpenapiCliPluginOptions` are `openApiCliPlugin` and `OpenApiCliPluginOptions`.
  - `@stone-js/browser-core`: `HttpMethod` (only `'GET'`) is `BrowserHttpMethod`, and `IRoute` is `IBrowserRoute`.
  - `@stone-js/http-core`: `IRoute` is `IHttpRoute`.
  - `@stone-js/pipeline`: `HookName` is `PipelineHookName`, and `defineMiddleware`, which wraps a pipe and shares its name with the core function that registers a middleware on the kernel, is `definePipe`.
  - `@stone-js/mcp-dev`: `CommandOptions` is `McpDevCommandOptions`.
  - `@stone-js/authz`: the class re-exported from CASL as `ForbiddenError` is `AbilityForbiddenError`. `@stone-js/http-core` has its own `ForbiddenError`; both answer 403, and the test says so.
  - `@stone-js/cache`: `StoreConfig` is `CacheStoreConfig`. `@stone-js/event-bus`: `ConnectionOptions`, `ConnectionFactory` and `ConnectionThunk` are `EventBusConnectionOptions`, `EventBusConnectionFactory` and `EventBusConnectionThunk`. `@stone-js/realtime`: `ConnectionOptions` is `RealtimeConnectionOptions`.

  `HttpMethod` of `@stone-js/router` and of `@stone-js/http-core` stay, as two declarations of the same union: the router runs in a browser and cannot depend on `http-core`. A type test in `@stone-js/use-react-core` fails if they ever disagree.

  ### Breaking

  - Before: `HttpMethod` from `@stone-js/openapi`. After: `OpenApiHttpMethod`.
  - Before: `openapiCliPlugin`, `OpenapiCliPluginOptions` from `@stone-js/openapi/cli`. After: `openApiCliPlugin`, `OpenApiCliPluginOptions`.
  - Before: `HttpMethod`, `IRoute` from `@stone-js/browser-core`. After: `BrowserHttpMethod`, `IBrowserRoute`.
  - Before: `IRoute` from `@stone-js/http-core`. After: `IHttpRoute`.
  - Before: `HookName`, `defineMiddleware` from `@stone-js/pipeline`. After: `PipelineHookName`, `definePipe`.
  - Before: `CommandOptions` from `@stone-js/mcp-dev`. After: `McpDevCommandOptions`.
  - Before: `ForbiddenError` from `@stone-js/authz` (CASL's class). After: `AbilityForbiddenError`.
  - Before: `StoreConfig` from `@stone-js/cache`. After: `CacheStoreConfig`.
  - Before: `ConnectionOptions`, `ConnectionFactory`, `ConnectionThunk` from `@stone-js/event-bus`. After: `EventBusConnectionOptions`, `EventBusConnectionFactory`, `EventBusConnectionThunk`.
  - Before: `ConnectionOptions` from `@stone-js/realtime`. After: `RealtimeConnectionOptions`.

- a522a97: refactor(core,http-core,env,realtime): remove the keys nothing read, and the two deprecations

  A configuration key that a package declares and nothing reads is a promise the framework does not keep: setting it changes nothing, and the application learns so in production. Each key below was found by searching the sources for a reader, and each is gone from the defaults, the types, the documentation and the starters.

  The two keys that were deprecated since 0.8 are removed rather than carried into 0.9: the 0.9 line is the one that freezes the contract.

  ### Breaking

  - Before: `stone.timezone`, `stone.locale` and `stone.fallback_locale` were declared by the core blueprint. After: gone. The locale and the time zone of an application belong to `@stone-js/i18n`, under `stone.i18n`.
  - Before: `stone.logger.useColors`. After: gone; the logger options that something reads (`level`, `useTimestamp`, `resolver`) stay.
  - Before: `stone.http.hosts.trustedPattern`, `stone.http.hosts.onlySubdomain`, `stone.http.cache`, `stone.http.subdomain.offset` and `stone.http.files.extensions` were declared. After: gone. They looked like checks on the host or on the files of a request that were never made. `stone.http.hosts.trusted` and `stone.http.proxies` are unchanged.
  - Before: `stone.http.body.defaultType`. After: gone. The type of a body is the one the request declares in its `Content-Type`, never one the application guesses.
  - Before: the options type of `@stone-js/env` declared `tld` and `protocol`, which no read ever looked at. After: they are gone from the type; a call that passes them is a type error, and its behavior does not change.
  - Before: `import { clearCache } from '@stone-js/env'`. After: no export. Nothing is kept between two reads of the environment, so there is nothing to clear.
  - Before: `stone.realtime.url` (and `@Realtime({ url })`) was the address a browser connects to, and was deprecated in favor of `clientUrl`. After: `stone.realtime.clientUrl` (and `@Realtime({ clientUrl })`). A realtime client configured with only `url` is refused, with an error that says the key was renamed `stone.realtime.clientUrl`. A connection's own `url` (the address of its Redis) is unchanged.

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

- e7b723d: fix(http-core): junk around a bracketed IPv6 Host is refused, not discarded

  `getHostname` looked for a bracketed IPv6 literal anywhere in the `Host` value and kept only what was inside the brackets. `Host: evil.com[::1]`, `Host: [::1]/x` and `Host: [::1]:abc` were therefore accepted and read as `[::1]`, while the same kind of junk around a name (`evil.com/path`) was refused. The literal must now be the whole value, with an optional numeric port, and anything else is a `BadRequestError` like every other malformed host.

  `[::1]`, `[2001:db8::1]:8080` and a literal with surrounding spaces are read as before.

- 159507e: fix(http-core): throwing an HTTP error from a server-rendered application answers its status, not 500

  In an application that uses `@stone-js/use-react`, `throw new NotFoundError(...)` from a page or a handler answered `500`, with a custom error page or without one. The same was true of `BadRequestError`, `UnauthorizedError`, `ForbiddenError` and `MethodNotAllowedError`. An application without React answered `404`, `400`, `401`, `403` and `405`, as it should.

  The HTTP error handler of this package tells these classes apart by their name. A server-rendered application replaces it, and the React error handler that takes its place reads the status off the error. These classes carried none, so every one of them was taken for an internal error. The status code of the response said the server had failed, while the page said the thing was not found. Robots, caches and monitoring read that status.

  Each of the five classes now declares its own status, `400`, `401`, `403`, `404` and `405`, the way `HttpError` carries the one it is built with, `AuthorizationError` declares `403` and a rate limiter's error declares `429`. A handler that reads the status off the error, the React one included, answers what the default HTTP handler already did. The declaration is a `number`, so a subclass can still stand for another status. An error of your own that extends one of them under a name of its own, which the default HTTP handler could not match by name and answered `500`, now answers the status of its parent.

  Nothing else changes. `InternalServerError`, `CookieError` and a plain `RuntimeError` are still `500`, an `HttpError` still answers the status it was built with, an error that declares its own status still answers it, and a page that sets its own status with `@PageStatus` still wins. This builds on the router change that gave `RouteNotFoundError` and `MethodNotAllowedError` of the router the same declaration.

- 76e57d5: fix(http-core): a CORS policy keeps its defaults, and a preflight is answered as a preflight

  Behaviour change: four things answered differently on a real preflight than the documentation, the starters and the `@Cors` decorator say. They share one cause, and measuring them on a real Node server showed it: the defaults of the policy lived in the HTTP blueprint, where a `set` replaces them and an adapter blueprint merges them again over what `@Cors` declared, and the answer to a preflight was the handler's own prepared response with a new status.

  - **`allowedHeaders` given as a string was ignored.** `allowedHeaders: 'Content-Type, Authorization'` was not read, and the headers the browser asked for were echoed back instead. A string of comma-separated names and an array now answer the same (`Access-Control-Allow-Headers: Content-Type,Authorization`). Nothing configured, or an empty string, still echoes the request's headers.
  - **`blueprint.set('stone.http.cors', { ... })` lost the defaults.** The form that the `CorsBlueprint` comment and the imperative starter recommend replaced the whole bucket, so a preflight carried `Access-Control-Max-Age: undefined`. The defaults now apply when the policy is read, to every key the application leaves out, however it wrote the policy: `maxAge` 86400, `successStatus` 204, no credentials, and `methods` left to `*`. `maxAge: null` sends no `Access-Control-Max-Age`, and no header is ever sent with the value `undefined` or `null`. The `cors` bucket is no longer part of `httpCoreBlueprint`, which is why `blueprint.get('stone.http.cors')` is now only what the application set.
  - **`@Cors` below `@NodeHttp` lost `maxAge`, `preflightStop`, `credentials` and `successStatus`.** A decorator stack is merged bottom-up, and the adapter's blueprint, which spreads `httpCoreBlueprint`, put its own defaults on top of what `@Cors` had declared. With the defaults gone from the blueprint, the order of the two decorators no longer matters.
  - **A preflight answered by `preflightStop` kept the handler's headers.** It carried the `Content-Type` and the `ETag` of a body it no longer had, and with a `successStatus` other than 204 the handler's body followed `Content-Length: 0` onto the wire, which a client reads as a protocol error. The answer is now the status and the CORS headers: no body, no `Content-Type`, no `ETag`, and no `Content-Length` on a 204 or a 304 (`Content-Length: 0` on any other status).

  Where a policy set as one object used to answer `Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE` for `methods` left out, it now answers `*`, as the same policy written key by key always did.

  The new tests send a real `OPTIONS` request to a real Node HTTP server, booted through the kernel and the adapter, and read the exact headers back. Eighteen of them fail on the previous sources.

- 06c8bca: fix(http-core): the default HTTP error handler leaves a non-HTTP event to its adapter

  `HttpErrorHandler` is registered as the kernel's default error handler, and that handler is one for the whole application. An application that stacks contexts over one domain (an HTTP service and a console, with `@NodeHttp()` and `@NodeConsole()`) therefore handed the errors of a console command to a handler written for HTTP events. It called `event.preferredType(...)` on an event that has none and failed with `TypeError: event.preferredType is not a function`. The error the command had raised was gone: the adapter's error handler was asked about the `TypeError`, and the log showed two copies of it.

  The handler now checks that the event is one it can answer. For any other event it throws the error it was given, unanswered and unlogged, which is exactly what the kernel does for an application with no default error handler: the error reaches the error handler of the adapter that raised the event, as it was raised. An HTTP event is handled as before.

  Reproduced on the published 0.8.20 in an application with `@NodeHttp()` and `@NodeConsole()`: a command that throws `boom from the command` logged `boom from the command`, then `event.preferredType is not a function` twice. With this change it logs `boom from the command` once, the same as a console-only application. The new tests in `@stone-js/testing` boot an application that carries the real HTTP blueprint and send it an HTTP event (answered 404 as before) and events of another context (the adapter sees the error that was raised, and fails on it the same way for `NotFoundError`, which the HTTP handler knows by name).

- 763250b: fix(http-core): an HTTP event reads its query from its url when no queryString was given

  `IncomingHttpEvent` built `query` from the `queryString` option alone. An event created from a URL that carries a query (`url: new URL('http://localhost/?name=Ada')`) answered an empty `query`, while its `path`, its `uri` and its `url.search` all carried `?name=Ada`: the event disagreed with itself. Every adapter passes `queryString`, so a served request was never affected, but a hand-built event, which is what a test builds, silently lost its query: `event.get('name')` was `undefined` and `event.query` empty. The browser event already fell back on the URL for the same reason.

  `query` is now read from the `queryString` when one was given, and from the query of the `url` otherwise. An explicit `queryString` still wins, even an empty one, so what an adapter passes is unchanged. The `queryString` property itself is left as it was given (`undefined` when it was not). The option and the README now say so.

  `@stone-js/validation` had the same kind of trap on its side, for the route parameters. `readSource(event, 'params')` answered `event.params ?? event.get('params')`. An HTTP event's `params` are the route's, so they are `undefined` until a route is resolved, which is the case for `validate({ params })` used as a kernel middleware, and the reader then fell back on `event.get('params')`, which looks for a field **named** `params` in the body the caller sent. A body `{ "params": { "id": "7" } }` passed a `params` schema that the request, with no route parameters, should have failed. An event that has `params` but no route yet now has none (`{}`), so the schema refuses what is not there. An event that declares no `params` at all (a CLI argument set, a message) is still asked for an input of that name.

  The new tests build the real HTTP event: a query read from a URL, with every accessor, with the hash left out and with an explicit `queryString` winning (also when empty or when it carries a leading `?`), and the `params` source of an event no route was resolved for, through `readSource`, `validateEvent` and `validate()` as a kernel middleware.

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

- 48629ef: fix(modules): safer defaults for resources, mcp, auth, authz and openapi

  Eight defects found by the 0.9.0 audit, each shown by a request sent to a real application. Nothing exported is renamed, no existing configuration key changes, and two options are added, both optional.

  **`@stone-js/resources`**

  - `onViolation: 'warn'` published the model. It logged the breach and returned the raw data, so the one setting meant to trade integrity for availability sent every field the schema hides (`{"id":1,"passwordHash":"SECRET-HASH","internal":true}`). It now answers with what the schema declares of the data, at every depth, without the values that broke the contract, and the log line says so. A schema that does not say which fields it exposes (a union, a record, a dialect whose fields cannot be read) leaves nothing to answer with, and is refused as under `throw`.
  - A handler that returned an error response on a `resource` route (`notFoundHttpResponse({ error })`) had the error body projected against the model schema and answered 500. A response with a status of 400 or more now goes out as the handler wrote it.

  **`@stone-js/mcp`**

  - A tool that failed answered an anonymous caller with the text of the exception (`password=hunter2` in a connection error). An error that carries a 4xx status keeps its message, because it is what the route's HTTP endpoint answers and an agent needs it to explain a refusal. Anything else answers `The tool failed.`, a failure that is not a protocol error answers `Internal error`, and the reason goes to the log next to the tool's name.
  - A batch of 2000 calls in one request was run whole. `stone.mcp.maxBatch` (new, default `100`) bounds it, and a larger batch is refused with 413 before any tool runs. `0` refuses batches, `Infinity` lifts the limit.
  - A request from a browser page on any site was served. `stone.mcp.allowedOrigins` (new, default none) lists the origins that may call the endpoint, and a request that carries an `Origin` header which is not listed is refused with 403. Agents and SDKs send no `Origin` and are not affected. `'*'` accepts any origin.

  **`@stone-js/auth`**

  - `auth` was not composable: `auth: true` on a route inside a group that said `auth: 'admin'` replaced the group's requirement, and a token holding only `read` reached it. The scopes of a route are now added to the group's (declared composable, like `authz`), and `true` is not asked for as a scope. A group written with `defineRoutes` or with `@Controller` behaves the same.
  - A 401 had no `WWW-Authenticate` header. `AuthenticationError` carries `Bearer`.
  - The kernel middleware read `event.getHeader` on every event, so a command or a queued job failed with `The error handler for TypeError is not provided`. An event that is not an HTTP request goes through.

  **`@stone-js/authz`**

  - The kernel middleware read `event.getUser` on every event and failed the same way for a command or a queued job. It lets such an event through.

  **`@stone-js/http-core`**

  - The `ForbiddenError` of CASL, re-exported by `@stone-js/authz`, declares no status, so the adapters that read the status off the error answered 500 where the Node error handler (which tells classes apart by name) answered 403. `errorStatusCode` reads the name too, for `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError` and `MethodNotAllowedError`.

  **`@stone-js/openapi`**

  - The `/docs` explorer loaded `swagger-ui-bundle.js` from `unpkg.com/swagger-ui-dist@5` with a floating major and no `integrity`. It now loads release 5.36.0 with the `sha384` digest of the script and of the stylesheet, and `crossorigin="anonymous"`. A `swaggerUi.version` of your own loads without a digest, as before.

- 84eec7c: fix(http): the status an adapter reads off an error is one rule, in http-core

  Every HTTP adapter's error handler carried its own copy of the statement that turns a failure into a status, and the copies had drifted: the Node HTTP and Google Cloud Functions handlers read only `error.cause.status` while the others also read `error.statusCode`. A rule copied seven times is a fix that has to be made seven times, and one copy is always forgotten.

  The rule now lives once, in `errorStatusCode(error, fallback = 500)` of `@stone-js/http-core`, and the Node HTTP, Google Cloud Functions, AWS Lambda, Tencent SCF, Azure Functions, Alibaba FC and Fetch error handlers all call it. The order is `error.statusCode`, then `error.cause.statusCode`, then `error.cause.status`, then the fallback.

  One answer changes, and only for a claim that was never a status an error can have. The helper believes an integer from 400 to 599 and skips anything else: a `statusCode` of `200` on a failure answered success, and a number outside 100 to 999 made the platform throw from inside the handler that exists to not throw. Such a place is now skipped and the next one is read, so an error that declares `200` and whose cause declares `413` answers 413, and a lone `200` answers 500. A typed error (`BadRequestError`, `HttpError`, an error from a body parser) keeps its status.

- c5e895c: feat(http): a refusal by a default request limit says which key raises it, and where it is documented

  The request limits are defaults (`stone.http.limits.maxHeaders` 100, `maxCookies` 50, `stone.http.files.upload.limits.*`, `stone.http.body.limit`, and multipart refused unless `MetaFilesEventMiddleware` is installed). A request they refuse used to be answered 431, 413 or 415 with a short message and nothing in the log that told the operator which setting to raise. Each refusal now writes one line at the `info` level: what was refused, the limit and its value, the exact key, how to raise it (`blueprint.set(...)`, with a value that is double the current one) and the address of the documentation (`https://stonejs.dev/docs/adapters/node-http#request-limits`). Nothing of the request (no header, no cookie, no value) is written, and a request that passes writes nothing. The default `stone.logger.level` is `error`, so these lines show once the application logs at `info`; the page says so.

  Node refuses a request with more than `maxHeadersCount` headers (or headers beyond `maxHeaderSize`) itself, before Stone.js sees it. With the defaults that is the case an application meets first, so the Node adapter now logs it too, through a `clientError` listener that answers exactly the bytes Node answers by default (431, 413, 408 or 400, nothing when the socket is gone or a response has begun). This refusal exists from Node 22.24.0, the floor of the framework.

  No default, status code or response body changes. `@stone-js/http-core` exports `UploadLimitError` (an `HttpError`, still named `HttpError` for the error handlers, which also says which upload limit was crossed), `refusalNotice` and `limitRefusalNotice`. `RequestLimitsMiddleware`, `BodyEventMiddleware` and `FilesEventMiddleware` now declare `logger` in their constructor argument: the kernel and the adapter already provide it, and a subclass with its own constructor passes it on to `super`.

  Also fixed: an upload that crossed a limit while a file was being written left an unhandled promise rejection (`ERR_STREAM_DESTROYED`) behind, from the cleanup of `getFilesUploads`. The cleanup now waits for the stream to close, the temporary files are still removed and the answer is still 413.

- 7e668b2: fix(http-core): an option given to `setCookie` beats the application-wide cookie default

  Behaviour change: `stone.http.cookie.options`, the attributes applied to every cookie a response sets, was applied over each cookie when the response was prepared, so it overwrote the option a `setCookie` call had given. `response.setCookie('theme', 'dark', { httpOnly: false, path: '/app', maxAge: 60 })` under a default of `{ httpOnly: true, path: '/', maxAge: 3600 }` was sent as `Max-Age=3600; Path=/; HttpOnly`, and nothing said so. It also made `clearCookie` impossible under a default `maxAge`: the `maxAge: -1` that expires a cookie was replaced by the default, and the browser kept the cookie.

  The default now fills in only what the call did not give (`{ ...default, ...call }`), cookie by cookie. An option the call set to `false` or `0` still wins, which is how a call turns a default off. An option left `undefined` counts as not given, so `{ secure: undefined }` cannot switch an application-wide `secure: true` off by accident. Applications that set no `stone.http.cookie.options`, and calls that give no option, are not affected.

  The new tests prepare a real response the way the kernel does and read the `Set-Cookie` headers back, and send a real request to a real Node HTTP server and parse the headers it receives. Nine of them fail on the previous sources.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- 2b3cb1b: fix(http-core): a static file is served when its directory has a dot in its path, and a request for a dotfile is refused as such

  `send`, which streams the files, refuses every path part that starts with a dot (`dotfiles: 'ignore'`, its default) and checks the whole path it is given. `streamFile` gave it the absolute path of the file, so an application deployed under `/srv/.app/dist`, or built into `.output/public`, could not serve a single file: the dot of the folder it was deployed in was taken for a dotfile that a client had asked for, `send` reported a 404, and `streamFile` turned it into an `InternalServerError`. On the Node adapter the client was not even answered with that error: the error response is built on the response builder that still holds the file to stream, so it streams the same file again, fails again, and the request is never answered. The same failure hit `GET /.env`, which got an error instead of "not found".

  The rule is now applied where a client chooses a path. `StaticFileMiddleware` reads the path of the request below `rootDir`: a part that starts with a dot (`/.env`, `/.git/config`, `/sub/.hidden`) is not served and the request goes on, as for a file that is not there (a 404 from the rest of the application). `streamFile` takes the absolute path of the file it is handed as trusted and no longer passes `dotfiles` to `send`, so the folder an application lives in does not matter.

  Behaviour change: a file under a dotted directory is now served where it failed, `GET /.env` answers as a missing file instead of an error, and a file that an application hands to a response from a folder that starts with a dot is streamed. The `dotfiles` option of `stone.http.files.download`, which `send` already read, keeps its meaning for the request path and is now read by the middleware: `'ignore'` (the default) passes the request on, `'deny'` answers 403, `'allow'` serves the dotfile. An application that set `dotfiles: 'allow'` as a workaround for a dotted directory still serves dotfiles, as before, and can remove the option to refuse them. A dot folder such as `/.well-known` is refused by default, like any other (set `dotfiles: 'allow'` to serve it). Nothing public is added or removed.

  The new tests use real directories, the real middleware, the real `streamFile` and `send` on a Node server on an ephemeral port, for five directory layouts (a plain one, `.app/dist`, `.output/public`, a dot folder in the middle of the path, several dot folders): the file and a file of a sub directory are served, the precompressed copy is served encoded, `/.env`, `/.git/config`, `/sub/.hidden`, `/.well-known/security.txt` and `/sub/../.env` are refused with a 404 (also when a compressed copy exists), `%2eenv` is not served, `dotfiles: 'allow'` and `'deny'` are honoured, and a file handed to a response from a dot folder is streamed. 48 of the 62 fail on the previous sources.

- 06ceeb7: fix(http-core): a precompressed static file is served as the file that was asked for, encoded

  Behaviour change: when a client accepts an encoding listed in `stone.http.files.defaultCompressionEncoding`, `StaticFileMiddleware` answers a request for `/app.js` with the compressed copy next to it (`app.js.gz`, `app.js.br`). The copy was sent as a file in its own right: the gzip one with no `Content-Encoding` and the type `application/gzip`, so a browser asking for a script received an archive, and the brotli one with `Content-Encoding: br` but the type `application/octet-stream`, because the type was read from `app.js.br`. The `.gzip` and `.brotli` copies had the same wrong type, and `.gz` is the only extension of the default key that never got a `Content-Encoding`.

  A copy that is served for a request which named another file is now that file, encoded:

  - `Content-Encoding` is the encoding the key gives for the copy's extension (`'.gz': 'gzip'`, and `'.zst': 'zstd'` if the application adds it).
  - `Content-Type` and the filename in `Content-Disposition` are those of the file under the extension (`text/javascript` and `app.js` for `app.js.gz`).
  - `Vary: Accept-Encoding` is added, because the same URL is now answered with different bytes to clients that accept different encodings.

  A file asked for by its own name is not changed: `/archive.gz` is served as a gzip archive, with no `Content-Encoding`, whatever the client accepts. The fallback of the key, used when the blueprint has none, said `'.gz': 'gz'`; it now says `'gzip'`, which is also what `httpCoreBlueprint` always said.

  What the key does is now written on its type: it maps the extension of a compressed copy to the encoding a client has to accept for that copy to be served, and the same name is the `Content-Encoding` sent.

  The new tests serve a real directory through the kernel and the Node HTTP adapter, on an ephemeral port, and read the exact headers and the bytes back (decompressing them). Fourteen of them fail on the previous sources.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- 865579c: fix(http-core): the published types resolve for a strict consumer

  `@stone-js/http-core` referenced `send`, `accepts` and `range-parser` from its **published** declarations while their `@types/*` sat in `devDependencies`. So a consumer compiling with `skipLibCheck: false`, which is what a careful team turns on, got three `TS7016` errors from inside our own package and had to install type packages it never asked for.

  The three are `dependencies` now, which is what a package referencing them from its public API owes its consumers. Measured on a real install from the registry: those were the only three errors of that kind across every published entry point.

  Also in `@stone-js/rate-limit`, the guard that decides whether a value identifies a subject is now a **type guard**. It already made `String(value)` safe, and the comment said so; saying it in the type says it to the compiler instead, which is what the analyser was asking for.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
  - @stone-js/core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- 9ba6f7b: refactor: one Web request normalizer, in the layer that owns HTTP

  `@stone-js/fetch-adapter` and `@stone-js/azure-functions-http-adapter` each carried their own copy of the same hundred-line file for reading a Web request: lower-casing headers, picking the client address out of a forwarding chain, deciding whether a body can become a string, and reading that single-shot body once. The two copies differed by nine lines, all of them in one list: the order of the headers that platform's edge writes the client address into.

  That list is the only part that is genuinely per-platform, so it is now an argument rather than a constant, and the reader itself lives once in `@stone-js/http-core` as `normalizeWebRequest(request, ipHeaders)`. It is runtime-agnostic by construction: `Request`, `Headers` and `URL` exist in Node, in a browser and at the edge, and it touches nothing else. It types against a duck shape rather than the nominal `Request` class, because a platform's own request class is Web-shaped without being that exact type, and typing against the class is what forced the second copy in the first place.

  Six symbols consequently stop being exported by those two adapters: `NormalizedRequest`, `headersToRecord`, `resolveIp`, `isTextualContentType`, `readRawBody` and `normalizeRequest`. They were implementation details of an adapter that had no reason to publish them, and their replacements are exported from `@stone-js/http-core`. Each adapter now publishes only its `IP_HEADERS`, which is the one thing it actually knows.

  `@stone-js/alibaba-fc-http-adapter` keeps its own reader, deliberately. Alibaba FC hands the handler a plain object, not a request: its headers are a record of strings or arrays and its body is already a `Buffer`, so there is no Web request there to normalise. It takes from `http-core` what is genuinely shared, the normalized shape and the header-level predicates, and keeps the part that is FC's own. Reuse follows what the platform hands over, not what the file is named.

  Removing the copies also removed the coverage they contributed, which uncovered two things worth more than the deduplication. Neither adapter had a single test that carried a request through its own middleware: every test asserted one piece in isolation, so the path from the platform handler to the answer had never been executed once, and a mis-wired normalizer would have passed. Both now have that test, a real request in and a real answer out. And both error-path tests were quietly proving nothing: they caught the rejection and accepted either outcome, and they set `stone.adapter.errorHandlers` while the kernel reads `stone.adapter.errorHandlers.default`, so the error handler was never reached. Both now assert that the adapter answers instead of throwing, and that the handler was consulted.

  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/filesystem@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- 2c11b54: fix: an agnostic error carrying a status is answered with it, not 500

  The HTTP error handler mapped errors by name with a 500 fallback, so any error from an agnostic module answered `500` however clearly it had declared otherwise. Authorization's `403` was already reaching callers as `500`; a rate limit's `429` would have followed.

  An error that declares a `statusCode` in the 4xx/5xx range is now answered with it, together with its `statusMessage` and its headers, which is how a `Retry-After` travels out of a module that knows nothing about HTTP. Anything outside that range, or no declared status at all, still answers `500`: a module cannot talk the platform into an invalid response by mistake.

  - @stone-js/core@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/filesystem@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15

## 0.8.14

### Patch Changes

- a67a77b: fix: an event's identity is one notion, computed one way

  `fingerprint()` is how anything that has to survive one event being handled twice finds its way back:
  a renderer stores its loader results under that key on the server and reads them under the same key
  in the browser. It was implemented twice, in two packages, and the two drifted.

  **A server-rendered page with a query string never found its own data.** An HTTP event keyed on the
  pathname alone, a browser event on the pathname _and_ the query, so a render of `/tasks?page=2` stored
  its data under `GET|/tasks` while the hydrating browser looked for `GET|/tasks?page=2`. Nothing
  failed and nothing was logged: the page simply refetched on every URL that carried a query. Measured
  on the SSR lab application, which wrote `GET|/` for `/?name=Ada`, and now writes `GET|/?name=Ada`.

  **And a non-latin URL threw.** The HTTP event used bare `btoa`, which only accepts latin1, so
  `/東京` failed with `InvalidCharacterError` from inside a render. The two implementations also
  disagreed on latin1 accents, `btoa` encoding `é` as one byte and the browser's UTF-8 path as two, so
  `/café` produced two different keys for the same page.

  `urlFingerprint` now lives in `@stone-js/core` and both events use it. The query is part of the
  identity, because `/tasks?page=2` and `/tasks?page=3` are two pages with two sets of data; the origin
  is not, because the same route served from two hosts is the same route. `IncomingHttpEvent`'s `full`
  form still narrows further with the user agent and the IP.

  **`IncomingEvent` gains a `fingerprint()` of its own**, so an event that carries a payload rather than
  a URL has an identity too: its type and a stable serialization of its metadata, with keys sorted at
  every depth and the timestamp excluded, because a server render and a browser render of the same
  event happen at different moments and must agree. Before this, dispatching such an event into a
  renderer failed with `event.fingerprint is not a function`, thrown from the kernel's error handler,
  which named nothing a reader could act on.

  The tests for both events were restating their implementation with `btoa`, which is why the drift
  survived: each one proved that the formula equalled itself. They now assert the properties that
  matter, and are pinned to the shared formula, so the two cannot disagree again without a failure.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- 8c2b600: fix(http-core): compression no longer breaks a page bigger than 1 kB

  A React page whose rendered HTML passed 1 kB came back as an error page: empty `<title>`, no markup,
  and a snapshot carrying nothing but `{"error":{"name":"TypeError"}}`. The error, once it could be
  read, was `response.removeHeader is not a function`.

  `CompressionMiddleware` is global, and it is written for an HTTP response. In an application that
  renders rather than serves, what comes back is a browser or a native response: it extends the core
  `OutgoingResponse` and has no `setHeader`, no `removeHeader`, no `addVary`, because nothing is going
  over a wire. The middleware reached for all three.

  **The 1 kB threshold is what made it hide for so long.** Compression only engages above it, so a
  welcome screen worked, every starter's test passed, and the failure waited for a page with real
  content on it. It then presented as a `TypeError` with no message, on a rendering path that never
  mentions compression.

  The middleware now returns a response it cannot compress untouched. Compression is a transport
  concern, and a response that is not going over a transport has nothing to negotiate.

  **The suite for it was rewritten rather than adjusted.** It asserted that `setHeader` had been called
  on an object literal, which can pass while nothing is compressed and while the response is the wrong
  type entirely — it did pass, throughout. It now uses real responses and real zlib, and asserts that
  the bytes coming out decompress back to the bytes going in, that `Vary` names `Accept-Encoding`, and
  that `Content-Length` is gone. The regression has its own case: a rendered response above the
  threshold comes back untouched instead of throwing.

  - @stone-js/core@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/filesystem@0.8.13

## 0.8.12

### Patch Changes

- 047d9b0: feat: a route declares what it answers with, and an application names its own envelope

  Two declarations that remove two kinds of boilerplate.

  **`response` on a route.** A route already says what it is: its path, its verb, what it accepts, whether it is protected. Now it can say what it answers with, so the handler stays about the domain:

  ```ts
  @Post('/tasks', { response: { type: 'json', status: 201 } })
  create (event: IncomingHttpEvent): Task { return this.tasks.add(event.get('body')) }

  @Delete('/tasks/:id', { response: { type: 'no-content' } })
  remove (event: IncomingHttpEvent): void { this.tasks.remove(event.get('id')) }
  ```

  `json`, `jsonp`, `html`, `text`, `file`, `redirect` and `no-content`, with a status and headers, all optional and defaulting to JSON with `200`. A method decorator still wins: `@JsonHttpResponse(201)` produces the response itself, and when a handler has already answered, the route option steps aside. The published contract reads the same declaration, so a route answering `201` is documented as answering `201` without saying it twice.

  **`stone.resources.envelope`.** An endpoint answering a page returns something like `{ items, meta }`, and `items` and `meta` are not fields of a model: shaping that object published the wrapper as if it were the thing, which applications worked around with a middleware of their own. Naming the word once is enough, and everything around the payload is left as it was:

  ```ts
  blueprint.set("stone.resources.envelope", { payload: "items" });
  ```

  Undeclared by default, deliberately: guessing which key holds the payload would quietly mangle a model that happens to have a field by that name.

- c971168: fix: authentication reads the header, and a contract describes the API

  Six defects reported from a pilot application, each reproduced before it was touched.

  - `@stone-js/auth` read the bearer token with `event.get('Authorization')`, and that accessor deliberately refuses to read headers, because it also reads the query string and the body. So the real header was ignored, every request stayed anonymous, and `?Authorization=` would have been read in its place. It reads `getHeader` now.
  - `@stone-js/openapi` documented every endpoint under `/`: a route's `path` is the pathname of the event it is answering, and no event is bound while generating a document. It reads the declared template, translates `:id` into `{id}`, declares the parameters the template requires, and publishes both paths for an optional segment.
  - A Zod 4 schema converted to `{}`, an empty JSON Schema meaning "anything", so every documented body and response was silently unconstrained. A schema that can describe itself is now asked to.
  - An explicit `contract:` block replaced everything derived, so documenting one `404` deleted the derived success response. It merges instead, per status, and a declared success status replaces the derived one rather than joining it.
  - The derived success status was always `200`, even for a handler answering `201`. The response decorators now record the status they build, so the document cannot contradict the code it came from.
  - `@stone-js/resources`: every `@ApiResource` the container resolved crashed on `checker`, an optional dependency read straight off the container, which resolves any name it is asked for and throws when nothing is bound.
  - `@stone-js/core`: `@Middleware` could only ever declare kernel middleware, so a middleware that reads the matched route could be registered from a blueprint but not from the decorator. `layer: 'app' | 'kernel' | 'router'` closes that, `global` keeps working.

  Packaging: `@stone-js/i18n`, `@stone-js/mcp-dev`, `@stone-js/openapi` and `@stone-js/use-react-native` published types referencing `@stone-js/cli` while declaring it as a dev dependency only. It is an optional peer now, so an application is never asked to resolve a package nobody told it about.

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- 13cebd1: fix: authentication reads the header, and a contract describes the API

  Six defects reported from a pilot application, each reproduced before it was touched.

  - `@stone-js/auth` read the bearer token with `event.get('Authorization')`, and that accessor deliberately refuses to read headers, because it also reads the query string and the body. So the real header was ignored, every request stayed anonymous, and `?Authorization=` would have been read in its place. It reads `getHeader` now.
  - `@stone-js/openapi` documented every endpoint under `/`: a route's `path` is the pathname of the event it is answering, and no event is bound while generating a document. It reads the declared template, translates `:id` into `{id}`, declares the parameters the template requires, and publishes both paths for an optional segment.
  - A Zod 4 schema converted to `{}`, an empty JSON Schema meaning "anything", so every documented body and response was silently unconstrained. A schema that can describe itself is now asked to.
  - An explicit `contract:` block replaced everything derived, so documenting one `404` deleted the derived success response. It merges instead, per status, and a declared success status replaces the derived one rather than joining it.
  - The derived success status was always `200`, even for a handler answering `201`. The response decorators now record the status they build, so the document cannot contradict the code it came from.
  - `@stone-js/resources`: every `@ApiResource` the container resolved crashed on `checker`, an optional dependency read straight off the container, which resolves any name it is asked for and throws when nothing is bound.
  - `@stone-js/core`: `@Middleware` could only ever declare kernel middleware, so a middleware that reads the matched route could be registered from a blueprint but not from the decorator. `layer: 'app' | 'kernel' | 'router'` closes that, `global` keeps working.

  Packaging: `@stone-js/i18n`, `@stone-js/mcp-dev`, `@stone-js/openapi` and `@stone-js/use-react-native` published types referencing `@stone-js/cli` while declaring it as a dev dependency only. It is an optional peer now, so an application is never asked to resolve a package nobody told it about.

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 97a6730: Clear the quality findings this cycle's work raised.

  Two are worth naming because they were real, not stylistic. An authorization failure built its message
  with `String(subject)`, so refusing a class or an instance said `Not allowed to read [object Object]`
  — an error that names nothing. And two regular expressions could be made super-linear by their own
  input: a trailing-slash strip in the test-module scan, and the declaration-rewriting pattern in the
  shared build, both rewritten so no input can force them to backtrack.

  The rest is shape: the SSG segment parser split into three named readers instead of one function
  holding every case, a nested ternary unfolded in the OpenAPI plugin, a duplicated directory walk
  shared in the build config, an escaped pattern read as `String.raw`, and a rejection path turned into
  a single exit so the error is raised where its message lives.

  `CORSHeadersMiddleware` and `MetaCORSHeadersMiddleware` are **removed**. They were deprecated with a
  documented replacement (`@Cors()` or `corsBlueprint`, the two ways a module is enabled), nothing in
  the framework used them, and a deprecated third activation path is worth deleting rather than keeping
  around to trip over.

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- 8b2bd5d: fix: CORS gets its two activation paths, and stops discarding the response it was meant to decorate

  `@Cors()` and `corsBlueprint` are the new, and only, ways to enable CORS. Both install it on the two dimensions it actually needs, because a cross-origin failure can happen on either side of the kernel:

  - **Kernel** (`HandleCorsMiddleware`): the normal path. Every response the kernel produces leaves with its CORS headers, and a preflight is answered outright with `preflightStop`.
  - **Adapter** (`EnsureCorsHeadersHook`, on `onBuildingRawResponse`): the last resort. When a request dies before or around the kernel, no kernel middleware ever ran, and a response without `Access-Control-Allow-Origin` is not a status the browser can read: it is an opaque network error. This is the same reason the framework carries an error handler at both levels.

  ```ts
  @Cors({ origin: ["https://app.example.com"] })
  @StoneApp({ name: "my-app" })
  export class Application {}

  // or, imperatively
  export const Application = defineStoneApp(handler, { name: "my-app" }, [
    corsBlueprint,
  ]);
  ```

  Nothing is allowed until you name an origin: with none configured, no `Access-Control-Allow-Origin` header is emitted at all, so enabling CORS never opens an application by itself.

  **`EnsureCorsHeadersHook` was replacing successful responses.** It handed its CORS middleware a `next` that unconditionally built a fresh `OutgoingHttpResponse.create({ statusCode: 500 })`, so `context.outgoingResponse` became an empty 500 (`content: undefined`, `prepared: false`) on **every** request, including the ones that succeeded. The wire response survived only by luck: every adapter's `ServerResponseMiddleware` copies the real response into the raw builder before this hook runs, and the hook's `addIf` will not overwrite a status that is already there. Anything reading `context.outgoingResponse` afterwards, a later hook, `onTerminate`, or an adapter that builds its response at that point, saw the empty 500 instead of the answer. It now decorates the response that exists and synthesizes one only when there is none, which is the case it was written for.

  **Both starters activate CORS again**, through the decorator and the blueprint respectively. They previously reached it through `defineBlueprintMiddleware(CORSHeadersMiddleware)`; `CORSHeadersMiddleware` is deprecated in favour of the two paths above, and is now the only thing that helper was used for in first-party code.

  **`BlueprintBuilder` asserts the pipeline still produced a blueprint** and otherwise throws a `SetupError` naming the broken contract. A build-phase middleware runs once, before any event, and must return `await next(context)`; registering a per-event middleware as one is the usual way to break that, since both shapes are `handle(context, next)` and neither the types nor the runtime object to it. The assertion is a private method on the builder it protects.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- Updated dependencies [0629318]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/filesystem@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/filesystem@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/filesystem@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/filesystem@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/filesystem@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/filesystem@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/filesystem@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Http core" extension will be documented in this file.

## Unreleased

## [0.1.3](https://github.com/stone-foundation/stone-js-http-core/compare/v0.1.2...v0.1.3) (2025-06-12)

### Miscellaneous Chores

- fix dependabot and sonarcloud issues ([#69](https://github.com/stone-foundation/stone-js-http-core/issues/69)) ([966e820](https://github.com/stone-foundation/stone-js-http-core/commit/966e82062ff7370a270a27b427e788d72562fafb))

## [0.1.2](https://github.com/stone-foundation/stone-js-http-core/compare/v0.1.1...v0.1.2) (2025-06-11)

### Miscellaneous Chores

- set right value in sonar config ([#67](https://github.com/stone-foundation/stone-js-http-core/issues/67)) ([507fb10](https://github.com/stone-foundation/stone-js-http-core/commit/507fb10c180f8a76e1a93fdf0749d066083f525d))

## [0.1.1](https://github.com/stone-foundation/stone-js-http-core/compare/v0.1.0...v0.1.1) (2025-06-05)

### Bug Fixes

- fix Inefficient regular expression, add security file and configure sonar cloud ([#55](https://github.com/stone-foundation/stone-js-http-core/issues/55)) ([0d36986](https://github.com/stone-foundation/stone-js-http-core/commit/0d369869add0f1630e9b5b2cd1421e57ee8d3865))
- fix sonar issues ([#56](https://github.com/stone-foundation/stone-js-http-core/issues/56)) ([b831895](https://github.com/stone-foundation/stone-js-http-core/commit/b831895497ad78853c6297d03ab0449b614ea055))

## [0.1.0](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.4...v0.1.0) (2025-06-04)

### Features

- major internal restructuring and cleanup ([#52](https://github.com/stone-foundation/stone-js-http-core/issues/52)) ([5dc19e8](https://github.com/stone-foundation/stone-js-http-core/commit/5dc19e88b97a10a08254fe79d8071a9023d59ff6))

This update delivers a comprehensive internal refactoring of the `http-core` module to align with the latest Stone.js standards and improve consistency across the ecosystem.

#### Changes included:

- Refactored core logic for `IncomingHttpEvent` and `OutgoingHttpResponse` to improve maintainability and clarity
- Enhanced typings across all exported utilities for stronger TypeScript support
- Introduced new HTTP features and options for response control and cookie handling
- Improved test coverage with additional cases for edge scenarios
- Fixed various internal inconsistencies and cleaned up outdated code
- Minor typo fixes in documentation

This refactoring ensures a more stable, extensible foundation for HTTP event processing in all Stone.js runtime adapters.

## [0.0.4](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.34...v0.0.4) (2025-01-21)

### Features

- add response util methods and response decorator ([1848d2c](https://github.com/stone-foundation/stone-js-http-core/commit/1848d2cc8e9419d9e370ae707c528a45d3c2ac5a))

## [0.0.34](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.33...v0.0.34) (2025-01-06)

### Features

- add new error classes and implement default error handler ([01ff480](https://github.com/stone-foundation/stone-js-http-core/commit/01ff4806cd9165b6846329e5f909f61f5c067d6a))

## [0.0.33](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.32...v0.0.33) (2024-12-08)

### Build System

- update @stone-js/core dependency ([34374e6](https://github.com/stone-foundation/stone-js-http-core/commit/34374e6c4f2f644afedac48ffd94e75996e1eca3))

## [0.0.32](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.3...v0.0.32) (2024-12-01)

### Miscellaneous Chores

- update Stone core dependency ([33a82b7](https://github.com/stone-foundation/stone-js-http-core/commit/33a82b77e98ade423889148c13f25ccd40b75c8a))

## [0.0.3](https://github.com/stone-foundation/stone-js-http-core/compare/v0.0.2...v0.0.3) (2024-12-01)

### Miscellaneous Chores

- upgrade mime version ([ed7c218](https://github.com/stone-foundation/stone-js-http-core/commit/ed7c2187bd85b6877da7cd9f8c94448716446e07))

## 0.0.2 (2024-11-30)

### Features

- implement http-core ([24dd4b3](https://github.com/stone-foundation/stone-js-http-core/commit/24dd4b3f1e59fc19fb65fa5316121fe4b68e4f41))

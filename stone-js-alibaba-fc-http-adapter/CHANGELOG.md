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

- eecc778: docs(alibaba-fc-http-adapter, azure-functions-http-adapter, gcp-cloud-functions-http-adapter, tencent-scf-http-adapter): the README entry snippets now run, and the GCP body statement says where the exact bytes are

  The "Usage" section of the four READMEs ended with an entry snippet that could not run. It called `stoneApp.run()`, but `stoneApp` is a factory function, not an app: the app is built with `stoneApp({ modules: [Application] }).run()`, so a reader who copied the line got a `TypeError`. On Alibaba FC and Tencent SCF the entry also wrote `exports.handler = await ...` and `exports.main_handler = await ...`, which is invalid in both module systems: the packages are ES modules, so the entry is now `export const handler = await ...` (FC) and `export const main_handler = await ...` (SCF). Every entry snippet now carries the imports it needs, and says to pass `App` instead of `Application` with the imperative form.

  The GCP "Request bodies" paragraph said the raw payload stays available on the event metadata. That holds for the text of a JSON, form or text body, but `event.metadata.rawBody` is the payload decoded as UTF-8, so for a binary body it is not the bytes the client sent. The paragraph now says what `event.body` is for each kind of body, and that the exact bytes of a binary body are on `event.body` and on `event.source.rawEvent.rawBody`.

  Nothing in the code changes. Each Usage snippet is now run by a test that reads it from the README of its package, compiles it the way the build does and executes it on the real adapter, router and kernel, so the README and the test cannot drift apart. `@stone-js/router` becomes a development dependency of the four packages for that purpose.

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

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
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

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/http-core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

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

All notable changes to the "Stone.js Alibaba FC HTTP Adapter" will be documented in this file.

## Unreleased

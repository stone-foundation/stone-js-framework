# Migrating to 0.9.0

0.9.0 is the API freeze: the last release that may break an application written against 0.8. Everything that was going to break, breaks here, and each break is one sentence in the form **Before** (what 0.8 did) and **After** (what 0.9.0 does, and what to write instead). From 0.9.0 on, what is listed in [`STABILITY.md`](./STABILITY.md) only changes under the rules written there.

How to read it:

- A line says what an application can notice, not what the code looks like inside. Fixes that only make a documented behavior true are not listed unless an application could have depended on the old one. The changeset of each pull request says the rest.
- The line ends with what to do. When it says "nothing", the break only touches an application that was already wrong.
- Names that changed and configuration keys that changed are in their own sections at the end, one line each.

Questions, and anything missing, go in [Discussions](https://github.com/stone-foundation/stone-js-framework/discussions). The answer to what the first real application reported is in [`PILOT-FEEDBACK.md`](./PILOT-FEEDBACK.md).

## Types and compilation

- **Route options on a decorator.** Before: `@Get('/x', { middleware: 12, name: 42 })`, and a wrong `rateLimit`, `validation`, `resource`, `auth`, `authz`, `mcp` or `contract` value on `@Get`, `@Post`, `@Controller` and the other route decorators, compiled and failed at the first request. After: the compiler refuses them as it already did for a route definition; correct the value it flags (#263).
- **`by` on a rate-limit rule.** Before: a rule without `by` throttled by address, silently. After: `by` is required on every rule; write `by: 'address'` to keep the old behavior, or name the subject you meant (#243).
- **`startersRepo`.** Before: `CreateAppConfig` declared `startersRepo`, which nothing read. After: the field is gone from the type; delete the line, and pass `--starters github:owner/repo` to use your own repository.
- **Shared helpers.** Before: `@stone-js/cache`, `@stone-js/queue`, `@stone-js/realtime` and `@stone-js/config-source` each exported their own `resolveModuleDefault`, and `@stone-js/cli` its own `getFileHash`. After: `resolveModuleDefault` is exported by `@stone-js/core` only and `getFileHash` by `@stone-js/filesystem` only; import them from there.
- **`getServerContent`.** Before: it returned a string. After: it returns a `Promise<string>`, because `react-dom/server` is now loaded where the server renders; await it.

## Startup refuses what used to fail late

- **A route naming a resource or a schema nobody registered.** Before: the application started, and the route failed at its first request. After: the application refuses to start, with a `SetupError` that names the route and the missing name; register the name or remove the key.
- **An error handler that names no error.** Before: `@ErrorHandler()` without `error`, or `defineErrorHandler(handler)`, registered a handler that never matched. After: startup stops with a `SetupError` naming the handler; give it the error it handles.
- **An alias that hides a binding.** Before: `container.alias(key, 'name')` with a name already used by another binding replaced it silently. After: it throws a `ContainerError` of type `alias_conflict`; pick a name that is free. The same key aliased twice to the same name stays fine. An alias is never repointed either: to make a key resolve to something else (a test double, for example), bind the key itself, `container.instance('directory', fake)`, rather than aliasing a second name to it.
- **`getEnum` with a default.** Before: a value not in the enumeration passed through when a default was given. After: it fails at startup on that value; an empty value is refused unless the enumeration lists it.
- **`getObject` in `@stone-js/env`.** Before: `url:https://example.com:8080` read as `{ url: 'https' }`, `flag:1` as `true`. After: an entry is cut at its first colon only, and `1` and `0` stay numbers; compare to the number, or write `true` and `false`.
- **The environment is not cached.** Before: a value read through `@stone-js/env` was kept for the life of the process. After: every read goes to the environment, so a change to `process.env` is seen by the next read; read once at boot, in a configuration, a value you want fixed.
- **A live configuration.** Before: `@Configuration({ live: true })` wrote to the Blueprint the process shares, and a key set during the first event stayed for the rest. After: each event gets its own copy; a live configuration that edited `stone.kernel.middleware` or `stone.kernel.lifecycleHooks` never had an effect on the event it ran in, and still does not.
- **`singleton: false` on a factory service.** Before: a service declared as a factory was always a singleton. After: it honors `singleton: false`.
- **A route path is text.** Before: the static text of a path was a regular expression, so `/file.json` also answered `/fileXjson` and `/c++` could not compile. After: dots, plus signs and parentheses mean themselves; if you relied on a pattern character in a path, use a parameter.
- **A declared address wins.** Before: `PORT` and `HOST` overrode a `url` that happened to spell `http://localhost:8080`, and an `https` URL without `isSsl` served plain HTTP. After: a declared `url` is never moved by them, and an `https` URL makes the server TLS when `server` holds the material for it.
- **A silent server.** Before: `stone build --ssg` waited out its timeout when `printUrls` was `false`. After: the build learns where to crawl without the announcement.

## HTTP requests and responses

- **The request line.** Before: `GET //evil.example/x`, `GET /\evil.example/x` and an absolute request target were read as a host, so `event.host`, `event.url` and the route could be the client's choice. After: the host is the checked `Host` header; a path that starts with `//` or `/\` is a 400 on every adapter, and a request without `Host` is a 400 (HTTP/1.0 on Node excepted). An application that serves `GET //x` on purpose must say so.
- **The port.** Before: `Host: localhost:8080` gave `event.url` without its port, so a domain route written with a port never matched. After: the port is kept; a port above 65535 is a 400.
- **Method override on Lambda and Tencent.** Before: `$method$` was accepted from any method (a `GET` became a `DELETE`), in any value, and `stone.http.allowMethodOverride` was ignored. After: they apply the Node rule: a `POST` only, to `PUT`, `PATCH` or `DELETE`, from the `X-HTTP-Method-Override` header or the `$method$` field, and only when the key allows it (it is off by default now, see the line on `stone.http.allowMethodOverride` below).
- **Signed cookies.** Before: with `stone.http.cookie.secret` set, a cookie that was not signed was read as a plain value. After: it reads as absent, including a cookie set by your own client-side code or set before the secret was enabled; see "Turning on a cookie secret" below.
- **A 5xx has no detail.** Before: an error that declared a 5xx status was answered with its message in the body. After: the body is the standard status text (`Bad Gateway`) and the detail goes to the log; a 4xx keeps its message.
- **A 4xx is logged at `info`.** Before: an invalid JSON body, a refused host, a 404 or a 405 wrote an `error` line with a stack, and for invalid JSON the body the client sent. After: one `info` line with the message and nothing else, which the default log level hides; lower the level to see it.
- **A client error says which error it is.** Before: the default JSON body of a 4xx was `{ "error": "<message>" }`. After: it is `{ "error": "<message>", "code": "<CODE>" }` when the error carries a stable code (`AUTHENTICATION_FAILED`, `INSUFFICIENT_SCOPE`, `VALIDATION_FAILED`, `RATE_LIMIT_EXCEEDED`, see the line on `error.code` under "Names, configuration keys and defaults that changed"), and a 5xx never carries `code`. A client that reads `error` needs nothing; a test or a client that compares the whole body must expect `code` too, or better, match on it.
- **`stone.http.json` is read by `JsonResponse` and `JsonpResponse`.** Before: `escape`, `spaces` and `replacer` were honored by every JSON response but these two. After: they are honored too, so `<`, `>` and `&` are escaped when you asked for it.
- **The built server keeps its bundle.** Before: a request for `/server.mjs`, its chunks or their `.map` files was served, and so were dotfiles. After: they answer 404; `stone.http.files.ignore` lists more paths, and to serve `/.well-known/` set `stone.http.files.download` to `{ dotfiles: 'allow' }`.
- **Body limit on Fetch, Azure and Alibaba.** Before: no limit. After: `stone.http.body.limit` applies with its default of `100kb`, like Node, Lambda, Tencent and GCP, and a larger body is a 413 with an `info` line naming the key; an unreadable value is a `SetupError`. Raise the key if you accept uploads there.
- **Multipart without a parser.** Before: Lambda and Tencent answered 200 with an empty body. After: they answer 415 and log the middleware to add (`MetaFilesEventMiddleware`).
- **A failed invocation fails.** Before: on Lambda, Azure Functions, Cloud Functions, Tencent SCF and Alibaba FC, a handler that threw was reported to the platform as a success (a 500 response resolved), so a message was acknowledged and never retried. After: the invocation fails and the platform's retry and dead-letter policy applies; set `rethrowOnError: false` on the adapter to keep the old behavior.
- **A 204 or 304 on Fetch.** Before: it answered 500. After: it carries no body, as the status requires.
- **Static files.** Before: a file with a space or an accent in its name was never served. After: the path is decoded once and served; `..`, null bytes and dotfiles are refused after decoding.
- **Alibaba.** Before: `x-forwarded-proto` went into the URL as it came. After: its first element is used, in lower case, and a value that is not a protocol means `http`; trusting the header at all is up to you.
- **Node `onStop`.** Before: a hook that threw or hung kept the process from leaving on SIGTERM. After: the grace period starts first, and a hook that throws is logged while the next ones run.

## Modules

- **`@stone-js/mcp`, who calls.** Before: any browser page could call the endpoint, a batch of any size was run, and a tool that failed told an anonymous caller the text of the exception. After: a request that carries an `Origin` header not in `stone.mcp.allowedOrigins` is a 403 (agents and SDKs send none), a batch over `stone.mcp.maxBatch` (default `100`) is a 413, and an unexpected failure answers `The tool failed.` while an error that carries a 4xx status keeps its message; throw a typed error for what an agent should read.
- **`@stone-js/mcp`, `tools/list`.** Before: it listed every tool. After: it lists the tools the caller can reach; guard the endpoint with `stone.mcp.route`, or read the list as a signed-in caller. `@stone-js/auth` and `@stone-js/authz` are now optional peers.
- **`@stone-js/auth`, groups.** Before: `auth: true` on a route inside a group that said `auth: 'admin'` replaced the group's requirement. After: the scopes of the route are added to the group's, so the stricter wins; a 401 carries `WWW-Authenticate: Bearer`.
- **`@stone-js/validation`, forged input.** Before: a client could send a `validatedBody` field and have a handler that read it with `event.get` take it for what the route validated. After: the request is refused with a `ValidationError` whose issue has the code `reserved`; read the value with `event.getMetadataValue('validatedBody')`.
- **`@stone-js/resources`, `onViolation: 'warn'`.** Before: it logged the breach and returned the raw model, hidden fields included. After: it answers with what the schema declares, without the values that broke the contract; a response with a status of 400 or more on a `resource` route goes out as the handler wrote it.
- **`@stone-js/openapi`, `HEAD`.** Before: every `GET` came with a `HEAD` operation of the same `operationId` in the derived document. After: the router still answers `HEAD` for a `GET`, but the document no longer lists it, so a client generated from it has no duplicate function; a `HEAD` the application declares itself is still listed. Code that builds a route table from the document sees no implicit `head` entry.
- **`@stone-js/openapi`.** Before: the explorer loaded Swagger UI from the floating `5`. After: from `5.36.0`, with an integrity hash that is recomputed on each upgrade of the pinned version.
- **`@stone-js/cache`.** Before: the default key of `@Cacheable` was a 32-bit hash, so two calls could collide, and a Redis `clear()` without a prefix emptied the whole database. After: the key is a SHA-256 of the arguments (the cache is cold once), the default Redis prefix is `cache:`, `clear()` scans only that prefix, and keys written without one are no longer read.
- **`@stone-js/rate-limit`, Redis prefix.** Before: `prefix: 'app'` wrote `appKEY`. After: a prefix that does not end in `:` gets one (`app:KEY`); the default and every prefix that already ended in `:` give the same keys as before.
- **`@stone-js/notifications`.** Before: `notify()` rejected when a resolver or a template threw, and answered `queued: true` when the queue refused. After: a resolver that throws leaves that recipient out, a template that throws is a non-retryable `failed` outcome for the channel, and `queued` is `false` when nothing was queued.
- **`@stone-js/i18n`.** Before: with no `locales`, any string a client sent became a locale and a malformed one was a 500. After: a candidate that is not a valid language tag is skipped like an unsupported one, and the next source or the default is used.
- **`@stone-js/cloud-file`.** Before: the S3, GCS and Azure drivers let `../other/secret.txt` through. After: a `..` segment or a NUL byte is a `CloudFileError` before the store is asked.
- **`@stone-js/event-bus`.** Before: `emit()` resolved when EventBridge refused an entry, and one target that threw stopped the others. After: it rejects with an `EventBusError` carrying the entry's code, and every target is attempted before the failures are reported.
- **`@stone-js/realtime`.** Before: the client's `connect()` stayed pending forever when the socket could not open, and a dropped connection was never noticed. After: it rejects with a `RealtimeError` naming the endpoint, and reconnects with a capped backoff (`reconnect: false` turns it off). The Node WebSocket server also initializes the application once at start, so a kernel `onInit` hook runs once at start as well as once per event.

## Tooling and frontend

- **A project is declarative by what it declares.** Before: a file under `app/` that merely mentioned `@Page` or `routerBlueprint` in a comment or a string made the project declarative. After: only a declaration counts, so a file that merely mentions the names no longer turns on lazy views or makes the project read as client-side or server-side rendered; declare what you mean.
- **`stone init`.** Before: it left `package.json` with the id of the starter as its name. After: it writes the name you asked for, or the directory name made valid for npm.
- **`stone <command> --help`.** Before: it printed the help of the CLI. After: for a task the program does not know, it is handed to the application's wildcard command with its flags.
- **Head values.** Before: a function given as a head value was written into the page as its source code. After: it is left out, with a warning in development.
- **Page headers.** Before: `@Page('/path', { headers })` had no effect. After: the headers are applied to the response before the handler runs, and a header the handler returns still wins.
- **`react-dom/server` is out of the browser bundle.** Before: every page loaded it. After: it is imported where the server renders; a custom Vite config that listed it in a `vendor` chunk should drop it.
- **`stone dev`.** Before: an unknown `.js` address answered 500, a page added while it ran was not seen, and the environment script was not served where a page asks for it. After: an unknown script answers 404, new pages are seen, and the script is served where the build puts it.

## Turning on a cookie secret

Before: cookies were read as plain values whether or not they were signed. After: once `stone.http.cookie.secret` is configured (32 characters or more: a shorter secret is refused when a cookie is set), only cookies the server signed are read, so a cookie set by client-side code (a `theme` set in the browser) or by a third party is invisible on the server, and so is every cookie set before you enabled the secret. Read the first kind on the client, and expect to sign users in again once.

## Names, configuration keys and defaults that changed

One line per change: before, after, what to do. Renamed types and classes first, then configuration keys and their defaults.

- Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
- Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
- Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).
- **@stone-js/cli.** Before: a plugin received `context.command === 'dev'` for `stone dev`. After: `'serve'`. Compare against registered names only (`build`, `serve`, `preview`, `export`, `typings`, `init`, `list`, `cache`, `test`).
- **@stone-js/cli.** Before: `stone init my-app --starters @stone-js/blog-starters`. After: `stone init my-app --from @stone-js/blog-starters`. With `npm create`: `npm create @stone-js@latest my-app -- --from @stone-js/blog-starters`.
- **@stone-js/cli.** Before: `DEV_COMMANDS` of `@stone-js/mcp-dev` was `['dev', 'serve', 'preview']`. After: `['serve', 'preview']`.
- Before: `AuthConfigError` from `@stone-js/auth`, whose `name` was `'AuthConfigError'`. After: `AuthConfigurationError`, whose `name` is `'AuthConfigurationError'`. An error handler registered under the old name must use the new one.
- Before: `error.code` was `undefined` on fifteen module errors. After: each has a stable `code`: `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`. Code that tested `error.code === undefined` to recognise them must test `error.name` or the new code.
- **@stone-js/use-react, @stone-js/use-react-native, @stone-js/node-cli-adapter.** Before: `import { internalUseReactBlueprint } from '@stone-js/use-react'`. After: not exported. Merge `useReactBlueprint`, or declare the options you need.
- **@stone-js/use-react, @stone-js/use-react-native, @stone-js/node-cli-adapter.** Before: `import { internalUseReactNativeBlueprint } from '@stone-js/use-react-native'`. After: not exported. Merge `useReactNativeBlueprint`.
- **@stone-js/use-react, @stone-js/use-react-native, @stone-js/node-cli-adapter.** Before: `import { STONE_BRAND_COLOR } from '@stone-js/node-cli-adapter'`. After: not exported.
- **@stone-js/node-cli-adapter.** Before: `NodeCliAdapter`. After: `NodeConsoleAdapter`.
- **@stone-js/node-cli-adapter.** Before: `NodeCliAdapterError`, whose `name` was `'NodeCliAdapterError'`. After: `NodeConsoleAdapterError`, whose `name` is `'NodeConsoleAdapterError'`. An error handler registered under the old key (`errorHandlers: { NodeCliAdapterError: ... }`) must use the new one.
- **@stone-js/node-cli-adapter.** Before: `NodeCliErrorHandler`, `NodeCliErrorHandlerOptions`. After: `NodeConsoleErrorHandler`, `NodeConsoleErrorHandlerOptions`.
- **@stone-js/node-cli-adapter.** Before: `NodeCliAdapterContext`, `NodeCliEvent`, `NodeCliExecutionContext`, `NodeCliAdapterResponseBuilder`. After: `NodeConsoleAdapterContext`, `NodeConsoleEvent`, `NodeConsoleExecutionContext`, `NodeConsoleAdapterResponseBuilder`.
- **@stone-js/node-cli-adapter.** Before: `nodeCliAdapterResolver`, `SetNodeCliResponseResolverMiddleware`. After: `nodeConsoleAdapterResolver`, `SetNodeConsoleResponseResolverMiddleware`.
- **@stone-js/notifications.** Before: `defineNotice(WelcomeNotice, { name: 'welcome' }, true)`. After: `defineNotice(WelcomeNotice, { name: 'welcome', isClass: true })`. The old call keeps working for now, and the editor shows it as deprecated.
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
- **@stone-js/react-native-adapter.** Before: `stone.adapter.platform` was `'react-native'` on a React Native app. After: it is `'react_native'`. Read it through the exported constant (`REACT_NATIVE_PLATFORM`) and nothing changes for you; a literal `'react-native'` compared with the platform id, written by hand in an app or a module, must become `'react_native'`.
- **@stone-js/router.** Before: `defineEventHandler` imported from `@stone-js/router`. After: `defineRouteHandler`.
- **@stone-js/router.** Before: `@Page(...)` and `PageOptions` from `@stone-js/router`. After: removed. Declare the route with `@Get`, `@Post`, ... or `defineRoutes`.
- **@stone-js/router.** Before: `new KeyRouterError(...)` or a handler registered for `KeyRouterError`. After: `KeyRoutingError`, same messages.
- **@stone-js/router.** Before: `DispacheClass`, `DispacherType`, `IDispacher`. After: `DispatchClass`, `DispatcherType`, `IDispatcher`.
- **@stone-js/router.** Before: `CommandOptions` imported from `@stone-js/router`. After: `RouterCommandOptions`.
- **@stone-js/router.** Before: `MethodNotAllowedError` imported from `@stone-js/router`. After: `RouteMethodNotAllowedError` (its `name` is still `'MethodNotAllowedError'`).
- **@stone-js/router.** Before: `BindingKey` and `BindingValue` imported from `@stone-js/router`. After: import them from `@stone-js/core`.
- **@stone-js/core.** Before: `@Stone({ alias: 'users' })` and `defineStone(UserRepository, { alias: 'users' })`. After: `@Service({ alias: 'users' })` and `defineService(UserRepository, { alias: 'users' })`. The old forms keep working until 1.0.0.
- **@stone-js/use-react.** Before: `<StoneLink to='/about' defaultNav>`. After: `<StoneLink name='about'>` (or `href='/about'`); `defaultNav` does not exist.
- Before: `blueprint.set('stone.filesystem', { disks: [...] })`. After: `blueprint.set('stone.cloudFile', { disks: [...] })`. The old key is not read.
- Before: `constructor ({ fileSystem })` for the default disk and `constructor ({ storage })` for the manager. After: `constructor ({ cloudFile })` and `constructor ({ cloudFileManager })`; `fileSystem` and `storage` are no longer bound.
- Before: the type `FilesystemConfig`. After: `CloudFileModuleConfig`.
- Before: `stone.timezone`, `stone.locale` and `stone.fallback_locale` were declared by the core blueprint. After: gone. The locale and the time zone of an application belong to `@stone-js/i18n`, under `stone.i18n`.
- Before: `stone.logger.useColors`. After: gone; the logger options that something reads (`level`, `useTimestamp`, `resolver`) stay.
- Before: `stone.http.hosts.trustedPattern`, `stone.http.hosts.onlySubdomain`, `stone.http.cache`, `stone.http.subdomain.offset` and `stone.http.files.extensions` were declared. After: gone. They looked like checks on the host or on the files of a request that were never made. `stone.http.hosts.trusted` and `stone.http.proxies` are unchanged.
- Before: `stone.http.body.defaultType`. After: gone. The type of a body is the one the request declares in its `Content-Type`, never one the application guesses.
- Before: the options type of `@stone-js/env` declared `tld` and `protocol`, which no read ever looked at. After: they are gone from the type; a call that passes them is a type error, and its behavior does not change.
- Before: `import { clearCache } from '@stone-js/env'`. After: no export. Nothing is kept between two reads of the environment, so there is nothing to clear.
- Before: `stone.realtime.url` (and `@Realtime({ url })`) was the address a browser connects to, and was deprecated in favor of `clientUrl`. After: `stone.realtime.clientUrl` (and `@Realtime({ clientUrl })`). A realtime client configured with only `url` is refused, with an error that says the key was renamed `stone.realtime.clientUrl`. A connection's own `url` (the address of its Redis) is unchanged.
- Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.
- **@stone-js/http-core.** Before: on Node, and on Cloud Functions when it reads the stream, a urlencoded body was parsed by `qs`, so `user[name]=ada` gave `{ user: { name: 'ada' } }`. After: names are not paths, it gives `{ 'user[name]': 'ada' }`; send a nested shape as JSON.
- **@stone-js/http-core.** Before: on AWS Lambda and Tencent SCF a urlencoded body was a `URLSearchParams` instance. After: a plain object (`event.getBody()` reads fields by name, and a repeated name gives an array).
- **@stone-js/http-core.** Before: on Fetch, Azure and Alibaba a body that was not valid JSON reached the handler as `{}` with the text on `event.metadata.rawBody`, a JSON scalar was wrapped (`5` gave `{ value: 5 }`), a repeated form name kept its last value and a `text/*` body gave `{}`. After: a malformed body or a scalar is answered `400 Bad Request` before the handler runs, a repeated form name gives an array and `text/*` is the string.
- **@stone-js/http-core.** Before: on Cloud Functions, whatever the Functions Framework made of the body was the body (a `+json` type was a string), a body above `stone.http.body.limit` was read whole, and a multipart body with no files middleware gave `{}`. After: the bytes the framework kept are read by the rule above, a body above the limit is a `413`, and a multipart body is a `415` that names `MetaFilesEventMiddleware`.
- **@stone-js/http-core.** Before: `getCharset(...)` returned `undefined` for a `Content-Type` that names no charset, whatever fallback it was given. After: it returns the fallback, so `stone.http.body.defaultCharset` applies.
- **@stone-js/core, @stone-js/router.** Before: `layer?: 'app' | 'kernel' | 'router'` in the types of `@stone-js/core`, so `@Middleware({ layer: 'router' })` compiled with the core alone. After: `layer?: MiddlewareLayer`; `'router'` compiles for a program that imports `@stone-js/router`, which declares it. A package with its own pipeline declares its layer with `declare module '@stone-js/core' { interface MiddlewareLayers { mine: 'stone.mine.middleware' } }`.
- **@stone-js/openapi, @stone-js/mcp.** Before: `specPath: '/api.json'` and `docsPath: '/api-docs'` (or `docsPath: false`). After: `route: { json: '/api.json', docs: '/api-docs' }` (or `route: { docs: false }`), and `route: '/api.json'` when only the document moves. The old keys are not read.
- **@stone-js/openapi, @stone-js/mcp.** Before: no guard could be set on a contract route. After: `route: { json: { auth: true }, docs: { auth: true } }`.
- **@stone-js/telemetry, @stone-js/http-core, @stone-js/node-http-adapter.** Before: `stone.http.allowMethodOverride` defaulted to `true`. After: it defaults to `false`; set `stone.http.allowMethodOverride: true` to keep honouring `$method$` and `X-HTTP-Method-Override`.
- **@stone-js/telemetry, @stone-js/http-core, @stone-js/node-http-adapter.** Before: `stone.telemetry.serviceName` defaulted to `stone-app`. After: it defaults to `stone.name`, so a dashboard that grouped on the old name has to follow the application name or set the key.

## Decisions made while the freeze was open

Lines added by the follow-up decisions of the freeze (what a documented default became, what a decorator now refuses at startup).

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
- `container.alias(key, alias)`. Before: an alias of an alias was accepted and failed at the first `make()`. After: it resolves to the final key, and an alias that loops, or points at itself, throws a `ContainerError`.
- `stone.http.body.limit` with a value that is not a size, on Node, Lambda, Tencent SCF and Cloud Functions. Before: the limit became `100000` bytes silently. After: every request answers `500` and the log names the key; write a number of bytes or a size such as `'2mb'`.

## What did not change

The 0.8 names and keys that are not listed above keep working. Every name that was public in 0.8 and is not renamed or removed here is in [`api/`](./api/README.md) with a tier, and from this release the tier is what tells you how long it is promised.

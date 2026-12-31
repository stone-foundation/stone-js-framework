---
"@stone-js/authz": patch
"@stone-js/browser-core": patch
"@stone-js/cache": patch
"@stone-js/event-bus": patch
"@stone-js/http-core": patch
"@stone-js/mcp-dev": patch
"@stone-js/openapi": patch
"@stone-js/pipeline": patch
"@stone-js/realtime": patch
---

refactor(api): a name exported by a Stone.js package means one thing in the whole monorepo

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

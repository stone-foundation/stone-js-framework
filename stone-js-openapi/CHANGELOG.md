# @stone-js/openapi

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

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

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- a522a97: feat(openapi,mcp): stone.openapi.route, and how the public routes are protected

  The two contract routes had two keys (`specPath`, `docsPath`) and no way to put a guard on either, so an application that did not want its contract public had no option but to not use the module. They are now one key, `stone.openapi.route`, which takes the path of the JSON document, or `{ json, docs }`. Each of the two is a path, `false` (the route is not served) or an object with an optional `path` and any route option: `auth`, `authz`, `rateLimit`, `middleware`. The defaults are `/openapi.json` and `/docs`, and both stay public unless the application says otherwise, as before.

  An application that turns the document off and serves the explorer has to say where the explorer finds it (`swaggerUi.specUrl`): it refuses to start otherwise, with an error that names the key. The documentation of `@stone-js/openapi` and of `@stone-js/mcp` now says who can read what: the contract is public by default, and each MCP tool goes through the guard chain of its own route.

  ### Breaking

  - Before: `specPath: '/api.json'` and `docsPath: '/api-docs'` (or `docsPath: false`). After: `route: { json: '/api.json', docs: '/api-docs' }` (or `route: { docs: false }`), and `route: '/api.json'` when only the document moves. The old keys are not read.
  - Before: no guard could be set on a contract route. After: `route: { json: { auth: true }, docs: { auth: true } }`.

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

- d4bfa9b: fix(openapi): the derived document describes the application it was derived from

  The document `@stone-js/openapi` derives from the routing table disagreed with the application in seven ways. Each was found by reading a derived document against the application that produced it, and each is now fixed and covered by a test that boots a real application and reads `GET /openapi.json` the way a client does.

  - **A `GET` no longer comes with a `HEAD` of the same `operationId`.** The router answers `HEAD` for every `GET` and marks that route as its own. It is no longer documented, and a `HEAD` the application declared still is. Two operations that would share a name (a definition answering two methods, a route with an optional segment) are told apart: the first keeps the name, a later one takes its method as a suffix. A client generated from the document no longer has two functions of one name.
  - **The module's own routes are not in the document.** `/openapi.json` and `/docs` are how the document is served, not part of what it describes, so they carry `contract: false`, the opt-out every route has.
  - **A schema from a library this module cannot convert is not published as itself.** A Valibot schema used to be copied into the document as `kind`, `entries` and `~standard`. It is now `{ description, "x-stone-unconverted": "valibot" }`, a valid schema that says it was not described, and the gap is reported on the console like the others. A library that answers Standard JSON Schema is converted through it, with no dependency on the library.
  - **The document is OpenAPI 3.0.3 and says so everywhere.** The README, the package description and the repository README said 3.1. What a schema brings from a later draft is now said the 3.0 way: a `null` in a type list becomes `nullable: true`, `examples` becomes `example` (a Zod schema with `.meta({ examples })` produced the keyword 3.0 does not have), `const` becomes a one-value `enum`, and a numeric `exclusiveMinimum` becomes the boolean 3.0 has.
  - **`bearerAuth` is defined.** An operation required `bearerAuth` and `components.securitySchemes` was never written, which a tool reads as a requirement it cannot satisfy. Every scheme an operation requires is defined (an `http` `bearer` scheme, under the name `stone.openapi.securityScheme` gives), and a requirement written by hand that nothing defines is reported.
  - **A list is an array.** A `GET` that lists a resource was documented with the schema of one item, while the resource answers an array of them. A `GET` on `/tasks` next to a `GET` on `/tasks/:id` is now documented as an array of the item. A list the router gives no sign of is stated with `collection: true` on the response, and `collection: false` states the other thing. A path that is one thing, `/me`, is not guessed into a list.
  - **The server keeps its port.** The Node adapter builds `event.url` from the hostname, so a document fetched from `localhost:8080` advertised `http://localhost`. The port is now read from the `Host` header, and only the port: the hostname stays the one the adapter validated.

  One more was found by the test that validates a whole derived document. A route with an optional segment (`/:lang?/about`) is documented on two paths, and the shorter one declared a `lang` path parameter its path does not have, which a 3.0 tool refuses. A path parameter is now declared only on the paths that carry it.

  Nothing is added to the public surface of the package: no new export, and `api/openapi.api.txt` is unchanged. Two optional fields are new on existing types: `collection` on `OpenApiResponse`, and `securitySchemes` on the document's `components`.

  An application that publishes its contract, or feeds it to a client generator or to a checker, should update.

  To run the new tests, this package now has `@stone-js/http-core`, `@stone-js/resources` and `@stone-js/testing` as development dependencies.

- 829ab1e: fix(openapi): the build plugin no longer warns on every command when there is no document to read

  The plugin is auto-discovered whenever `@stone-js/openapi` is installed, and it generates frontend types from a document a build script leaves in the project. Most applications only serve their contract and have no such document, yet every `stone` command that prepares the application (`build`, `dev`, `preview`, `console`) printed `no OpenAPI document found at .stone/tmp/openapi.json`, which reads as an error. An absent document now means there is nothing to generate, and the plugin says nothing.

  Two things in the old message were also wrong, and are fixed:

  - The file the plugin reads has been `.stone/openapi.json` since plugin files moved out of `.stone/tmp` (the plugin context's `buildPath` is rooted at `.stone`), while the message and the documentation named `.stone/tmp/openapi.json`. A project that followed them was told the document was missing when it was there. The message and the documentation now name the file that is read. A document left in `.stone/tmp` is not read: every build sweeps that directory.
  - Any failure was reported as "no document found". A file that exists but cannot be read, or is not valid JSON, is now reported with its path and its cause (`EISDIR`, `Unexpected end of JSON input`), and no types are generated. A document declared with the `source` option still fails the build when it cannot be read.

  The new tests run the plugin through the CLI's own plugin context in a real project directory: no document, a document that parses, a corrupt one, an unreadable one, a declared file and a declared URL served by a local HTTP server.

- 4f43faa: fix(openapi): a response described by a resource is published with its schema, not an empty one

  A route that answers with a resource (`resource:` on the route, a registered name, or `@Returns()` on the handler) is documented from the schema that resource publishes. For a resource built with `defineResource({ schema })` the document carried `responses.200.content["application/json"].schema = {}` instead, with no warning. An empty schema means "anything", so the contract announced a response with no shape: a generated client lost its types, and a tool reading the document learned nothing. The same resource also lost the query parameter that selects its fragments.

  `defineResource` wrapped the schema in a promise even when it was handed a plain value, and the contract is derived without waiting. The promise was passed on as if it were a schema, and it serialised as `{}`. Two things change:

  - `defineResource` answers a static schema, static fragments, and whatever a synchronous function builds, as the values they are. A function that returns a promise still returns one, so everything that waits for `schema()` keeps working. This also gives `@stone-js/mcp` the output schema of such a resource, which it read the same way and never found.
  - A resource whose `schema()` or `fragments()` can only be had by waiting (an `async` method, or an asynchronous function given to `defineResource`) is no longer published as an empty schema. It is reported, with the route and the reason, like every other declaration that cannot be read, and the response is left without a payload schema. If its fragments are the asynchronous part, the response keeps its schema and only the selector parameter is reported. The abandoned promise no longer risks an unhandled rejection.

  No type changes. A resource with a synchronous `schema()` was already documented correctly and is unchanged, and so is the request side: the body and the query a handler validates were already published with their properties, `required`, enums and nested types.

  An application that defines resources with `defineResource` and publishes an OpenAPI contract should update. To have an asynchronous resource documented, return its schema from `schema()` instead of building it asynchronously.

- 796acb4: fix(openapi): the generated types no longer stop a backend build

  With an OpenAPI document at `.stone/openapi.json`, `stone build` of a backend application failed with `.stone/plugins/openapi-types.ts (1:7): Expected '{', got 'interface'`. The plugin wrote its types as a TypeScript module and also contributed that module to the application (`addModule`), so the generated entry imported it and the server bundle step, which only parses JavaScript, choked on the first `interface`. A React build did not notice, because Vite transforms TypeScript, which is why the plugin looked fine on a frontend.

  The contribution gained nothing on any target: the file holds only declarations, types are erased before anything runs, so the entry had no export to take from it. The plugin now writes the file and leaves it at that. The application imports the types from its own code, as before (`import type { paths } from '../.stone/plugins/openapi-types'`), where the bundler or the type checker removes the import. The file keeps its name and its content.

  A module another plugin contributes keeps working as it did: the i18n and mcp-dev plugins write JavaScript (`.mjs`), which is what the server bundle expects of a contributed module.

  The new acceptance test runs the real `stone build` on a TypeScript application and on a JavaScript application with no `tsconfig.json`, both with a document present, then starts the `dist/server.mjs` it produced and calls it over HTTP; the TypeScript one also type-checks code that imports the generated types. It failed with the error above before the change and passes after.

- 8ed63e4: feat(types): the module keys of a route are type-checked

  A module declares what it needs on a route under its own key (`rateLimit`, `validation`, `resource`, `auth`, `authz`, `mcp`, `contract`), and the router carries it without reading it. To stay agnostic, the router's `RouteDefinition` ends in an index signature, so every one of those keys was accepted with any value. `rateLimit: { max: 5, window: 60 }` compiled although a rule requires `by`, and so did `rateLimit: { maxx: 'many', by: 42 }`. At run time the first is counted on the caller's address, which is the one thing `@stone-js/rate-limit` argues against, and `tsc` said nothing.

  Each of the seven modules now adds its own key to `RouteDefinition` from its own package, with `declare module '@stone-js/router'`, using the type the module already accepts for the same declaration on a handler (`RateLimitInput`, `RouteValidation`, `RouteResource`, `ProtectInput`, `CanInput`, `McpInput`, `OpenApiOperation | false`). The router still names nobody. A route written as a definition is now checked: `defineRoute`, `defineRoutes`, the `definitions` of a router's configuration, and the `children` of a group.

  What stays as it was:

  - A key of a module that is not installed, and any key the application adds itself, is still accepted, because the index signature is still there.
  - The options a route decorator takes (`@Post(path, options)`, `@Controller(path, options)`) are not checked yet. The router derives their type with `Omit`, which drops every named property of a type that ends in an index signature, and fixing that narrows the router's own types, so it is left for 0.9.0.
  - Nothing is imported at run time. The augmentation is a declaration file, and the JavaScript each package ships is unchanged.

  `@stone-js/router` is now an optional peer dependency of the seven packages, for types only. Install it, which every routed application already does, and the check applies. Without it nothing changes, with one exception: an application that sets `skipLibCheck` to `false` and has no router gets `TS2307` from the package's `routeDeclarations.d.ts`. Keep the router installed, or leave `skipLibCheck` on.

  An application whose routes carry a value a module does not accept now sees it as a type error. Correct the value.

  `@stone-js/resources` also accepts what its documentation and its middleware already accepted and its types did not: a resource class, `@Get('/', { resource: TaskResource })` and `@Returns(TaskResource)`. `RouteResource` and `ReturnsInput` take a class in addition to a resource and a name. Without this the new check would have refused the documented form. No exported name is added.

  Two stale mentions are corrected along the way. `@stone-js/mcp` named the route key `openapi` in its README and comments, where the key it reads has been `contract` since the rename, and a comment in `@stone-js/rate-limit` showed a rule without `by`.

  Each package now has type tests, run by `test:types` against the built declarations under `strict` and `exactOptionalPropertyTypes`, with the forms the documentation shows that must compile and the forms that must be refused.

- 9f64c82: fix(router): the options of a route decorator are type-checked like a route definition (#263)

  The module keys of a route were type-checked when a route is written as a definition (`defineRoute`, `defineRoutes`, `@Routing`), and not when it is written as a decorator. `@Get('/notes', { rateLimit: { max: 5, window: 60 } })` compiled although a rule requires `by`, and so did `@Get('/notes', { name: 42, middleware: 12, domain: { not: 'a string' } })`. Both paradigms are supposed to say the same thing, and the declarative one was the one place where a route was not checked.

  The cause is `Omit`. A route definition ends in an index signature (it is what lets a module declare a key on a route without the router naming it), `keyof` such a type is `string | number`, so `Omit<RouteDefinition, 'path'>` excludes nothing and `Pick` over it keeps only the signature: every named member is lost. The options of `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Options`, `@Any`, `@Fallback`, `@Match`, `@Controller`, `@EventHandler` and the page decorators were all derived that way.

  `@stone-js/router` now exports `OmitKnown<T, K>`, an `Omit` that removes the members named by `K`, keeps every other named member with its type and its optionality, and keeps the signature. The route types derived from `RouteDefinition` (`DecoratorRouteDefinition`, `DecoratorGroupRouteDefinition`, `DecoratorPageRouteDefinition`, `FunctionalRouteDefinition`, `FunctionalRouteGroupDefinition`, `FunctionalPageRouteDefinition`) and the option types of the decorators use it, so a decorator takes the same keys, with the same types, as the definition form, including the keys the seven modules add from their own packages. A key nobody declared is still accepted, and still carried, as before.

  `Router` also kept its group definition typed with the default event type instead of its own, which only showed once the options were typed. It is now typed with the router's own.

  The event and the response a decorator's options are typed with default to `any` (`DecoratorRouteDefinition`, `DecoratorPageRouteDefinition`, `DecoratorGroupRouteDefinition`), where the other route types default to the router's own. A decorator is written on a class or a method that does not say which event it will receive, and a function is contravariant in its parameters, so a middleware written for `IncomingHttpEvent` (and its `next`) was refused by a default of `IIncomingEvent`. That is the form every middleware in the documentation takes, and it is what the first version of this change broke in 21 listings of the site before the default was widened. The option is still a list of middleware: `middleware: 12` is refused.

  Each package that adds a key to a route gains type tests for the decorator form, and `@stone-js/router` gains `types-tests/decorators.ts`, run by `test:types` under `strict` and `exactOptionalPropertyTypes`.

  Breaking: Before, a route decorator accepted any value under any option name (`@Get(path, { name: 42 })`, `@Post(path, { rateLimit: { max: 5, window: 60 } })`). After, the named options and the module keys are checked, so a wrong value is a compile error. Correct the value.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- Updated dependencies [a15b7e7]
- Updated dependencies [a522a97]
  - @stone-js/config@0.8.21

## 0.8.20

### Patch Changes

- Updated dependencies [998a38c]
- Updated dependencies [e3eaa2d]
  - @stone-js/cli@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/cli@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/cli@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/cli@0.8.16
- @stone-js/core@0.8.16
- @stone-js/config@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/config@0.8.15
- @stone-js/cli@0.8.15

## 0.8.14

### Patch Changes

- ed1bdb8: fix: an extension point can say which event it reads, and telemetry answers the probe

  **SJ-44, and its family.** `IPolicy.authorize` was a function-typed property with no type parameter, so narrowing it in an implementation was rejected (`TS2416`) and an application had to drop its `implements` clause. Swept every interface an application implements: `IPolicy` and `IAuthorizer` were exposed, `ICommandHandler.match` ignored the event type its own interface already carried, and the page interfaces were safe (their contexts are `any`). All now carry the type they read:

  ```ts
  class PostPolicy implements IPolicy<IncomingHttpEvent> {
    authorize(event: IncomingHttpEvent): boolean {
      return event.getUser<Actor>() !== undefined;
    }
  }
  ```

  A type-level check runs with the authz tests, and removing the parameter now fails the package build.

  **SJ-30.** The API explorer printed the path the spec route was _declared_ with, so behind a router prefix the page asked for `/openapi.json` and got a 404, while writing the prefix into `specPath` made the router apply its own on top (`/v1/v1/openapi.json`). The explorer asks the router for the URL of the named route now. `swaggerUi.specUrl` states it outright for a document hosted elsewhere.

  **A health probe, in `@stone-js/telemetry`.** Telemetry is what you read after the fact; a probe is the question asked in the moment by something that cannot read. Enabling telemetry publishes `/health`: `200` to route traffic here, `503` to stop, and a body naming which dependency said no. Checks are declared like anything else, and resolved through the container so a check can hold the client it is checking:

  ```ts
  @HealthCheck("database")
  export class DatabaseCheck {
    constructor({ db }) {
      this.db = db;
    }
    async check() {
      return await this.db.ping();
    }
  }
  ```

  It never hangs (a check that misses its timeout is a failed check) and never stops at the first failure. `stone.telemetry.health.path` moves it, `false` serves nothing.

  **And the gap the probe found:** a module that stays platform-neutral and returns `OutgoingResponse` had its response handed to the adapter raw, which failed where the adapter writes, with an error about a chunk that names nothing. The kernel translates the agnostic response through the platform's resolver now; a platform subclass still passes through untouched.

  Plus: the i18n boot warning names the cause that actually bites, a configuration replacing the whole `stone.i18n` bucket and dropping what the build injected, and the rule is documented for every plugin-fed bucket.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [311d395]
  - @stone-js/core@0.8.14
  - @stone-js/cli@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/config@0.8.13
- @stone-js/cli@0.8.13

## 0.8.12

### Patch Changes

- 03bf130: fix: a documented endpoint keeps its payload, and a translated app answers in the caller's language

  Found by reading a deployed contract and by building a bundle, not by reading code.

  - **The response of a documented endpoint was empty.** Writing `200: { description: '…' }` in a route's `contract` replaced the derived success response instead of describing it, so every endpoint whose author had documented it carefully lost its schema: 27 of 29 in a live API. Statuses merge per status and per field now; a _different_ success status still replaces the derived one, because an operation answering both `200` and `204` describes an endpoint that cannot exist.
  - **A request schema that normalises before it judges took the whole document down.** Requests are described as `input` and responses as `output`: a transform has no output shape, and asking for one threw out of the entire generation, so the contract endpoint answered 500 because one body trimmed a string. A schema that still cannot be described is now left out alone, and reported.
  - `$schema` no longer leaks into a document that declares OpenAPI 3.0, and an unnamed route no longer publishes `operationId: ""`.
  - **Translations discovered at build time now say which locales exist.** Content negotiation is skipped entirely when `stone.i18n.locales` is empty, so a caller asking for French got the fallback language, and under lazy loading (the default) that is how an application answers raw keys: only the resolved locale is fetched, and the resolved locale was never the caller's. The generated module declares the locales the scan found, so `Accept-Language` works with no configuration at all.
  - **`stone test` runs the framework inside the runner's module graph.** Discovery imports your modules at run time, and an installed package doing that sits outside the transform, so `import('app/Handler.ts')` reached Node directly and died on `Unknown file extension ".ts"`.
  - The three discovery middlewares are gone: `@ApiResource`, `@ValidationSchema` and `@Policy` carry their own registration, so nothing needs to read the metadata back out.
  - `ResourceContext<EventType, PrincipalType>` takes the event and the principal, `unknown` by default.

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

- Updated dependencies [03bf130]
- Updated dependencies [c971168]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12
  - @stone-js/core@0.8.12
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

- Updated dependencies [b2ff332]
- Updated dependencies [13cebd1]
- Updated dependencies [b568e53]
  - @stone-js/cli@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- d01d92b: Resources stand alone, and a contract is derived from everything a route declares.

  **Resources no longer depend on a validation module.** Exposing data required enabling
  `@stone-js/validation` and throwing without it — coupling with nothing to show for it. The module now
  carries its own `ContractChecker`, which reads _specifications_ rather than one library's API:
  Standard Schema first (Zod, Valibot, ArkType and others), then `safeParse`, `parse` or `validate`.
  Pass your own `checker` to teach it another dialect. A schema it cannot run raises rather than
  reporting success, and an asynchronous schema says so instead of serialising a promise.

  **The route option is `contract`, not `openapi`.** A route describes itself; OpenAPI is one way of
  rendering that description, and naming the option after a specification put that specification's name
  in the router's vocabulary. `contract: { summary }` states what the derivation cannot know, and
  `contract: false` keeps an endpoint out of the document.

  **Everything a route declares is now discovered, wherever it was written.** The document reads the
  route option _and_ the handler's own decorator — `@Validate`, `@Returns`, `@Protect`, `@Can` — for all
  four concerns. Both modules advertise working without a router, and a contract that only read route
  options documented half of such an application: endpoints listed, payloads missing. The keys are read
  as strings, so `@stone-js/openapi` still depends on none of those packages.

  **A named resource is documented.** Neither call site passed the resource registry, so
  `{ resource: 'task' }` — the recommended style — produced no documented response while an inline
  resource did. Both now hand over `stone.resources.registry`.

  **Fragments are part of the contract, not prose.** They were named in a description, invisible to a
  generated client, a form or a test. They are now an enumerated query parameter, under the name the
  application actually answers to (`stone.resources.params.fragment`), so a document never advertises a
  parameter the app does not have.

  **A declaration that could not be read is reported.** Omitting a contract we cannot build stays the
  rule — a wrong contract is worse than a missing one — but silence meant an endpoint shipped
  undocumented inside a document that looked complete. `stone openapi` prints one line per skipped
  declaration, naming the route and the reason, and the served handler logs the same.

- 35c159b: Resources declare what leaves as a schema, and hold themselves to it.

  A projection written as code answered "what does this endpoint return?" only to someone who read it
  and trusted it: nothing checked it, nothing documented it, and a field added to the model later leaked
  because a mapping was not updated. A resource now declares a **schema**, in whatever dialect the
  application already validates input with, and that one declaration does three jobs — it _is_ the
  projection (what it does not describe is not exposed), it validates the response before it is sent,
  and `@stone-js/openapi` derives the output contract from it.

  - `schema(context)` is the contract. `fragments(context)` names subsets a caller may select through a
    configurable query parameter (`?view=summary` by default), each a documented contract of its own
    rather than an ad-hoc filter.
  - `data(model, context)` is an optional, asynchronous hook resolved from the container: fetch a
    relation, translate a label, compute a total. Whatever it returns is what the schema validates.
  - `item`, `collection` and `response` are asynchronous. The previous synchronous path turned an async
    projection into `{}` without a word.
  - A breach raises `ResourceContractError` naming the field that failed. It fires on a genuine breach,
    never on a difference, since a schema strips what it does not describe. `onViolation: 'warn'` trades
    integrity for availability, explicitly.
  - The context now carries the authenticated principal and the event, so a resource deciding what a
    caller may see no longer has to be told by the handler.

  **Fixes a defect that made route-declared resources unusable with a response decorator.**
  `@JsonHttpResponse(201)` wraps the method itself, so by the time route middleware ran the handler had
  already produced a response; projecting that object produced an empty payload and dropped the status.
  The payload is now shaped in place, and the status, headers and everything else the handler chose are
  left alone.

  Also fixed, all found by consumers rather than by us:

  - `@ValidationSchema` was **invisible to TypeScript**: the barrel exported an interface and a decorator
    of the same name, and TypeScript drops a name two `export *` both provide. The interface is now
    `NativeSchema`, matching the `isNativeSchema` guard that already existed.
  - `@stone-js/auth`'s `AuthorizationError` is now `InsufficientScopeError`. It is thrown for a missing
    scope, and it shared a name with `@stone-js/authz`'s error for a policy denial, so an application
    mapping errors had to map two identical names from two packages.
  - The auth documentation described an `Authenticator` with `authenticate(event)` that was never
    shipped; it now documents `resolveUser`, which is the real extension point, and `event.getUser()`
    rather than `event.get('user')` — the principal travels through a resolver, so the generic accessor
    never reached it. The same mistake was in this module's own code.
  - Two decorator examples showed options that do not exist (`@Validation({ abortEarly })`,
    `@Authz({ abilities })`); they now show `schemas` and `resolveAbility`.

- Updated dependencies [9f074f8]
  - @stone-js/core@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- 298cff2: `stone mcp` describes the application you are actually running.

  It is a console command, so a blueprint it resolves for itself is the one a **console** boot produces:
  its adapters, its response type and every platform-conditional contribution belong to a different
  application than the one under `stone dev`. Everything platform-independent was right — routes,
  providers, the kernel handler — and everything else described an app that does not exist, without
  saying so.

  The running application now publishes its resolved configuration to `.stone/app-context.json`, and the
  MCP server reads it. A new `stone_describes` tool says which application the answers describe and how
  the server knows, so a fallback is visible rather than silently wrong.

  **Dev tooling only, with nothing to declare in your application.** `@McpDev()`, `mcpDevBlueprint` and
  `defineMcpDev` are **removed**: introspection is a development concern, and a development tool in an
  application's module graph makes a production build depend on a package the app does not need, for a
  feature nobody uses in production.

  `npm i -D @stone-js/mcp-dev` is now the whole setup. The CLI auto-discovers the plugin, which registers
  `stone mcp` and — on a development build only — injects the publishing hook. Options move to
  `stone.config.mjs` under `mcpDev` (server name, instructions, your own tools, `publishContext`), where
  the rest of the build is already configured. The browser build goes too: it existed to keep an app-side
  decorator inert in a SPA, and there is no longer anything app-side to neutralise.

  A file rather than a dev endpoint, deliberately: the Blueprint is assembled once before the first event
  and then read, so publishing it at boot _is_ the value. No port to discover, no route added to an
  application, no token to protect, and it works for a CLI or an edge context with no HTTP surface. What
  genuinely moves at run time is a different question, for a different tool.

  Two defects found on the way and fixed here. `@stone-js/cli` rewrote plugin-contributed relative
  specifiers against `.stone/tmp`, where a production entry lives but a development entry does not, so
  any plugin contributing a module was silently unresolvable under `stone dev` — `@stone-js/i18n`'s
  catalogue injection included. And `@stone-js/openapi`'s CLI plugin shipped with no default export
  (multi-entry re-exports named exports only), so first-party auto-discovery never loaded it at all.

- 7c2d459: feat(openapi): the contract derives itself from the router

  `OpenApiGenerator.addRouter(router)` reads the routing table and produces the document from it. A route already says what it is, so nothing has to be restated and nothing can drift:

  ```ts
  @Post('/users', { validation: CreateUserSchema, auth: true, openapi: { summary: 'Create a user' } })
  ```

  becomes a documented `POST /users` with its request body schema, its `security` requirement and its summary, without a second description of the endpoint anywhere.

  What each route contributes:

  | Route declares    | The document gets                                                                                                              |
  | ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
  | `path`, `method`  | the path item and its operation                                                                                                |
  | `name`            | `operationId`                                                                                                                  |
  | `validation`      | `request.body` / `request.query` / `request.params`, resolved through `stone.validation.schemas` when the route named a schema |
  | `auth` or `authz` | a `security` requirement, `bearerAuth` by default, configurable with `stone.openapi.securityScheme`                            |
  | `openapi`         | anything declared explicitly, which wins, because an author who wrote it meant it                                              |
  | `openapi: false`  | nothing: an opt-out for endpoints that must not be published                                                                   |

  A named schema class is **built through the container**, so a class whose `rules()` needs i18n or any other service contributes its real schema. That holds both at request time, where the container is already up, and in the new console command below, where the whole application is booted first. Only when nothing can build a class is it skipped, and then deliberately: a wrong contract is worse than a missing one, since inventing a shape makes a client be written against something that does not exist.

  **No router means no contract.** `stone.openapi` now fails with a `TypeError` naming the fix rather than publishing an empty document, because an empty contract is a lie about the application. Set `stone.openapi.deriveFromRouter` to `false` (or `stone.openapi.document`) to publish a hand-written one instead.

  The generator stays free of any dependency on `@stone-js/router`: it duck-types the two methods it needs, exactly as the router carries module props without depending on the modules.

  ## And from the console, where the application is fully booted

  ```bash
  stone openapi                       # print the contract
  stone openapi export -o api.json    # write it, to commit or to feed a type generator
  ```

  The console adapter boots the whole application before a command runs, which makes this the most
  complete way to produce the document: every schema class is built with the services it asked for, and
  what you get is exactly what the running application serves. Registered the same way the router
  registers its own `router list` command, and only on the console platform.

- f363bef: feat(openapi): CLI plugin that generates TypeScript types from OpenAPI contracts

  - Adds a `StoneCliPlugin` at `@stone-js/openapi/cli` that reads an OpenAPI 3.x or Swagger 2.x document at build time and emits TypeScript type definitions into `.stone/tmp/`. The runtime entry stays free of Node-only code.
  - Accepts `source` (path or URL to an external document). When omitted, reads `.stone/tmp/openapi.json` — the convention for a document produced by an earlier build step.
  - Uses `openapi-typescript` v7 as the engine, following the pattern established by `@stone-js/i18n/cli`.
  - The generated module contributes to the built app via `addModule`, so the frontend can import types that never drift from the API contract.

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

- 89af646: feat(openapi): serve the contract and its explorer from one opt-in line

  Every application rewrote the same handler with the same two routes, although the library already shipped `swaggerUiHtml()` and `OpenApiGenerator.build()`. Only the wiring was missing.

  `@OpenApi()` or `openApiBlueprint`, the two ways any Stone.js module is enabled, now serve `/openapi.json` and `/docs`, both configurable under `stone.openapi` (paths, `info`, routes, a pre-built document, Swagger UI options), with `docsPath: false` to serve the machine-readable contract alone.

  ```ts
  @OpenApi({ info: { title: "Tasks", version: "1.0.0" } })
  @StoneApp({ name: "my-app" })
  export class Application {}

  // or, imperatively
  export const Application = defineStoneApp(handler, { name: "my-app" }, [
    openApiBlueprint,
  ]);
  ```

  **The advertised server URL comes from the request**, not from configuration: the same artefact runs behind a local port, a load balancer and an API Gateway stage, so a URL frozen at build time is wrong for at least two of them. Declaring `servers` overrides it.

  The package now declares `@stone-js/core` as a peer dependency, which it imports and previously did not declare.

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

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3

## 0.8.2

## 0.8.1

# @stone-js/blog-starters

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 34b4066: fix(blog-starters): the agent-superpowers starter builds, runs and is tested for real

  The starter could not be built from the registry. `app/Application.ts` imported and used `McpDev` from `@stone-js/mcp-dev`, which does not export it (the module is development tooling: the CLI discovers it, nothing goes in `app/`):

  ```
  "McpDev" is not exported by "node_modules/@stone-js/mcp-dev/dist/index.js"
  ```

  `npm test` still passed, because the tests mocked `McpDev` and every other framework decorator, and faked the event. A second defect hid behind it: `TaskService` kept its tasks in a field, but the container is rebuilt for every event, so `POST /tasks` answered `{"id":1}` twice and `GET /tasks` answered `[]`.

  The starter now follows the article it goes with:

  - No decorator for `@stone-js/mcp-dev`. The project tool `project_notes` is declared in `stone.config.mjs` with `defineBuilderConfig({ mcpDev: { tools } })`, without arguments, because a tool with an `inputSchema` stops `stone mcp` from starting on 0.8.20.
  - `@stone-js/mcp` is shown too: `@Mcp()` on the application and an `mcp` option on `GET /tasks` and `POST /tasks` make `list-tasks` and `create-task` available at `/mcp`.
  - The tasks live in a store the app chooses (`TaskStore`, with `MemoryTaskStore` as the reference: one array per process, documented as such). The service holds no state. A refused title is a `422` with a reason over HTTP and a failed tool result for an agent. The title is read from the body only.
  - The README says what is true: the tool names, that the agent starts `stone mcp` itself from `.mcp.json`, that `.stone/app-context.json` is a snapshot read when the server starts, and what the starter does not do.
  - The mocked tests are replaced by 24 behavioural tests. Three files boot the real app with `createTestApp` and assert status, body and headers; one drives `stone mcp` with the official MCP SDK client over stdio, and starts `stone dev` on a free port so the snapshot is published for real. Run against the previous app they fail.
  - `vite` is pinned to 7 in `devDependencies`: Vitest takes Vite 8 from the registry, which does not lower the 2023-11 decorators, so any test importing a decorated class failed with `SetupError`. `@stone-js/testing` and the MCP SDK, which the tests need, are declared.

  Verified from the registry: a fresh copy installs with `npm install`, `npm test` passes, `stone build` produces `dist/server.mjs` without any `mcp-dev` code, and the built server and `stone dev` answer real HTTP and MCP calls.

- ce133fd: fix(blog-starters): the multi-tenant starter resolves the tenant from the host in a guard, and its tests run the real app

  The starter taught a controller scoped to `{tenant}.example.com` and read the tenant with `event.get('tenant')`. Run from the registry on 0.8.20 it did not work: a host pattern captures nothing, so every request, whatever its host, answered `200 {"tenant":"unknown","plan":"free","seats":1}`, and `?tenant=globex` answered with the globex plan, because `event.get` also reads the query string. Its README said an unmapped host "simply 404s", which was false. Its tests replaced the framework's decorators with no-ops and faked the event, so they passed while the app did not route.

  The starter now follows the article: a class middleware (`ResolveTenant`) turns `event.hostname` into a tenant, answers 404 for a host that maps to nobody, stores the tenant on the event with `setMetadataValue`, and the handler reads it with `getMetadataValue`. An admin surface lives on its own host with a route-level `domain`. A forwarded host is believed only from the proxies listed in `TRUSTED_PROXY_IPS` (empty by default). The README says what 0.8.20 does and what changes when the open router pull request on host constraints merges.

  The tests boot the real application with `createTestApp` and send one request per host (two tenants, an unknown tenant, another domain, the bare domain, a deeper subdomain, a port and letter case, the admin host, a tenant forged in the query string, the body or a header, forty simultaneous requests). They fail on the old starter and pass on this one. `stone test` is now the test script, `@stone-js/testing` and `@stone-js/env` are declared, the unused CLI adapter dependency is gone, and `vite` is pinned to 6 because the test runner otherwise resolves vite 8, which ignores the decorator setting `stone test` passes.

- 12eca96: fix(blog-starters): the `openapi-contract` starter answers, and its contract is read off the routes

  On the published 0.8.20, `POST /tasks` answered `500` on every request, valid or not. The route guarded itself with `validate({ body: NewTask })` as route middleware, which throws `Event is not bound` before the handler runs, and the handler read the body with `event.get('body')`. The starter's tests passed anyway: they replaced the framework's decorators with no-ops and called the handler with a fake event.

  The starter now shows the path the article teaches:

  - The route declares what it accepts and what it answers: `validation: { body: NewTask }`, `resource: 'task'`, `@JsonHttpResponse(201)`, and `contract` for the summary, tags and the `422` body. `@OpenApi()` serves `/openapi.json` and `/docs` from those declarations. The hand-written `OpenApiGenerator` document, which restated the route and claimed that "each operation references" a schema it inlined, is gone.
  - The handler reads `getMetadataValue('validatedBody')`, so a `validatedBody` key forged in the request body is ignored.
  - A `ValidationErrorHandler` answers `422`, and the `422` body is documented with the schema the handler sends.
  - The in-memory `TaskService`, whose list was lost between events, is replaced by a pure `createTask`. The starter says plainly that persistence is the app's own store.
  - The advertised server is declared from `PUBLIC_URL`, or `localhost` on `PORT`, instead of a hardcoded `http://localhost:8080` (the Node adapter does not pass the port on).
  - `GET /health` carries `contract: false`, and a committed `openapi.json` (from `npm run openapi`) is checked against what the app serves.

  The tests boot the real application with `createTestApp()` and assert status, body and headers, including that the request schema the document publishes predicts the API's answer to a set of bodies. `npm test` now runs `stone test`, which sets the decorator semantics. `vite` is pinned to 6 in `devDependencies`, because Vitest 4 otherwise resolves Vite 8, which ignores that setting. `@stone-js/env`, `@stone-js/resources` and `@stone-js/testing` are declared.

- 508edc8: feat(blog-starters): add the opt-in `spec-driven` starter

  A starter for spec-driven development, carrying one worked feature ("create a task") through the whole loop: a spec with numbered acceptance criteria (`specs/001-create-task.md`), the schema, acceptance tests that boot the real application with `createTestApp` and cite their criterion id in the title, a pure domain, the committed public contract (`specs/openapi.json`) and a test that fails when the code and the contract disagree.

  It ships its own checks: `npm run spec:check` fails when a criterion has no test, when a test cites an id the spec does not define, or when a cited test is skipped; `npm run contract:update` rewrites the contract on purpose through `stone openapi export`. `AGENTS.md` gives a coding agent the rules of the loop and the shortcuts it must not take, and `npm run agent:setup` registers `stone mcp` and copies the `stone-js*` skills of the installed `@stone-js/mcp-dev`.

  Request it with `npm create @stone-js@latest my-app -- --starters @stone-js/blog-starters --starter spec-driven`.

- 20026a8: fix(blog-starters): the stateless auth starter answers what its article says

  The starter booted, but most of what it claimed was false. Its error handler imported `AuthorizationError` from `@stone-js/auth`, where that class is now `InsufficientScopeError`, so an anonymous call to a guarded route answered `500` instead of `401`. It read the caller with `event.get('user')`, a lookup over the route parameters, the body and the query string: a valid token got an empty `200`, and `/me?user=evil` answered `evil`. `/login` read its body with `event.get('body', {})`, which looks for a field named `body`, so every token was minted for `demo`. And it shipped a public fallback for `JWT_SECRET`, so an app started without one accepted tokens that anyone could forge. Its tests mocked the framework decorators and faked the event, so all of this passed.

  The starter now follows the article. The caller is read with `getUser()`, the key comes from `JWT_SECRET` with no default (the app stops at boot without it), and `issuer`, `audience` and `algorithms` are pinned. The redundant error handler is gone (both errors carry their status code), and so is the endpoint that signed a token for any caller: `scripts/mint.mjs` stands in for the issuer. The tests boot the real app with `createTestApp()`, sign their own tokens and set their own secret. `vite` is pinned to 6 in the starter, because Vitest 4 otherwise installs Vite 8 and `stone test` fails on the first decorated class.

- 91666de: fix(blog-starters): the starters follow the behaviour of the code they install

  Each starter carried notes and workarounds for what 0.8.20 did, and some of its tests pinned that behaviour. They now describe and test what the code does today:

  - `isomorphic-validation`, `openapi-contract`: a request that carries a field named `validatedBody` or `validatedQuery` is refused with a 422 (issue code `reserved`), and the test says so. `openapi-contract` commits the contract the module derives today (no routes of its own, no `HEAD`), and its README says what the server URL looks like.
  - `multi-tenant`: the controller's `domain` reaches its routes, a literal host matches on any port, `{tenant}.example.com` captures a parameter, and the same method and path on two hosts is allowed. The README and the tests say so instead of listing workarounds.
  - `stateless-auth`: an `auth` route option without `@Auth()` stops the start, and a comment says it.
  - `agent-superpowers`: the tests expect `stone_check` and one `stone_routes` entry per method and path. The README documents `stone mcp --init` with an assistant flag, `stone check`, the snapshot read on every call and the arguments of a tool.
  - `realtime-chat`: no `@KeyRouting` extractor, no `connectionOf` shim, no throwaway first connection and no `external` entry for `ws`. `app/compat.ts` is empty and can be deleted. The README says what the Redis driver and the client do now.
  - `signed-url-uploads`: S3 signs the content type, so a body of another type is refused by storage, and `/complete` still deletes an object whose type is not allowed. The `AWS_REQUEST_CHECKSUM_CALCULATION` line is gone, because the driver builds its client with `requestChecksumCalculation: 'WHEN_REQUIRED'`.
  - `spec-driven`: `specs/openapi.json` is regenerated, and the README and `AGENTS.md` drop the 0.8.20 notes.

  The index README no longer lists a starter that does not exist (`api-as-tools`) and links the `agent-superpowers` and `spec-driven` articles.

- 9c5fe9f: fix(blog-starters): Vitest 5 replaces the 4.0.x hold in the blog starters too, as in the main starters

  The eight blog starters still declared `vitest` and `@vitest/coverage-v8` at `~4.0.18`, the range the main starters left for `~5.1.2` because it carries three Vitest advisories (GHSA-5xrq-8626-4rwp, GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8) and `npm audit` in a project scaffolded from it was red from the first install. They now declare `~5.1.2`, with the same tilde and for the same reason: npm 10 only resolves 5.1.2 among the 5.x releases tried.

  Each blog starter was copied to an empty directory, installed from the registry with `--ignore-scripts` on npm 10.9.4 (Node 22.22.1) and tested with `npm test`, once with `~4.0.18` and once with `~5.1.2`. Every install and every suite passes in both, with the same test counts.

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

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 1233f0e: fix(blog-starters): the `isomorphic-validation` starter answers instead of failing with a 500

  The starter guarded `POST /tasks` with `validate({ body: NewTask })` as route middleware and read the body with `event.get('body')`. On 0.8.20 the middleware throws "Event is not bound" on every request, so the route answered 500 for a valid body and for an invalid one, and nothing in the starter could notice: its tests replaced the framework's decorators with no-ops, passed `validate` a stub and handed the controller a fake event.

  The starter now does what the article teaches:

  - `@Validation()` on the application and `{ validation: NewTask }` on the route; the handler reads `event.getMetadataValue('validatedBody')`, the parsed value, never `event.get(...)`, which a client can forge.
  - The schema lives in its own file, `app/schemas.ts`, so the form imports it without importing the controller.
  - Tasks are kept by a `TaskStore` backed by an array outside the class. The old `TaskService` held them in a field, and Stone.js rebuilds the container for each event, so a task created by one request was gone on the next.
  - `ValidationErrorHandler` stays: it answers 422 with the issues keyed by source and field (`body.title`).
  - `frontend/NewTaskForm.tsx` is the form from the article (`useService('validator')`, `validator.validate(NewTask, values)`). The README says plainly that the starter ships no page around it.
  - `vite` is pinned to version 6 in `devDependencies`. A fresh `npm install` of Vitest pulls Vite 8, and `stone test` then fails every test with `Class decorators must be used with the 2023-11 decorators proposal`.
  - `@stone-js/testing`, the peer packages of the modules in use and the test tooling are now declared in `package.json`.

  The mocked tests are replaced by tests that boot the real application with `createTestApp` and assert status, headers and body: valid and invalid bodies, the 422 payload, stripped keys, a refused task not stored, tasks surviving between requests, a forged `validatedBody` ignored, and the form rendered in jsdom against the real container and the real API. Run against the previous application files, all 15 fail, while the six mocked tests they replace passed.

- e284a82: fix(blog-starters): the realtime-chat starter boots, builds and chats, and its tests can fail

  The starter did not start. Its `Application` declared `@NodeHttp({ default: true })` next to the WebSocket adapter and a `@RealtimeGateway`, and the app refused to boot:

  ```
  KeyRoutingError: `@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.
  ```

  `npm run dev` crashed with it. Its four tests passed anyway, because they replaced every decorator of `@stone-js/*` with a no-op and called the gateway methods on a hand-made event, so they could not see a missing adapter, a gateway that is never called, or a server that does not start.

  What was wrong, and what the starter does now:

  - It is a WebSocket app and nothing else: `@NodeWs()` is the one adapter. `@NodeHttp` and `@NodeConsole` are gone, and so are their packages.
  - The gateway announced `joined` on connect, to a room the socket had not joined, so the announcement reached nobody. It announces in `@OnSubscribe`, on the channel that was joined, with the number of members read from the connection store, and `@OnDisconnect` announces the new count.
  - The README sent `{ "type": "message", "channel", "payload" }`, which names no event and never reaches `@OnEvent`. It now documents the three frames the adapter understands, and a test sends the old shape to show it is ignored.
  - The README said to switch to Redis to scale across nodes. The Redis driver publishes every broadcast, but the Node adapter does not subscribe its sockets to it, so nothing reaches a socket on another node; the `redis: { url }` option it showed was not read at all. The README now says what one process holds, and what the starter does not do.
  - The tests start the real `Application` and `ChatGateway` on a free port with the real Node WebSocket adapter and drive them with real `ws` sockets: who is told about a join and a leave, with which count, who receives a message, that channels stay apart, that a socket which has not joined hears nothing, and the terminal client of the README. They fail on the previous starter (8 of 8, with the `KeyRoutingError`) and pass on this one.
  - `npm run chat -- <name>` is a small terminal client, so the README can be followed without writing a front end.
  - `npm test` runs `stone test`, and `vite` is pinned below 8 in `devDependencies`: Vite 8 does not lower the 2023-11 decorators, and the first decorated class a test imported failed.
  - `stone.config.mjs` keeps `ws` out of the server bundle. Inside it, `ws` is evaluated after the entry has started the adapter, and the server died at boot with `WebSocketServer is not a constructor`.
  - `npm run typecheck` is clean; before, the starter did not type-check.

  Two framework bugs of 0.8.20 are worked around in the starter, each marked where it lives and in the README: `@stone-js/router` and `@stone-js/realtime` read the socket event with `event.get('metadata')`, so no gateway method is ever called (`app/compat.ts`, PR #307), and the first socket of a freshly started server is not registered (a throwaway first connection, PR #344). Remove them when a release with those fixes is installed.

- 2e2c858: fix(blog-starters): the signed-url-uploads starter installs, runs and is tested against the real app

  The starter did not work from a plain install. The S3 driver needs `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`, which `@stone-js/cloud-file` declares as optional peers, so a plain `npm install` left them out and the first `POST /uploads/sign` answered 500 with a `CloudFileError`. Both are now dependencies of the starter.

  It also followed the article loosely. It now matches the verified recipe:

  - `/sign` checks the announced content type and size, picks the key itself (`uploads/<uuid>`) and signs the length. Before, the client chose the key (`avatars/<id>.png` from the body, default `file`), so clients overwrote each other, and nothing was checked.
  - `/complete` takes only a key of the shape `/sign` hands out, asks the bucket whether the object exists, reads its size and content type, and deletes and refuses what is too big or not an allowed type. Before, it recorded anything it was sent and never looked at the bucket. S3 does not sign the content type, so this check is the one that enforces it.
  - The records no longer live in an array in a service: a Stone.js service lives for one event. `Files` is a stand-in for your database.
  - A default disk that cannot sign (the local disk) is a 500, a deployment mistake, instead of a 400.
  - The signed URL no longer carries the checksum of an empty body that recent AWS SDKs add and S3 refuses for a real file: the app asks the SDK to compute a checksum only when an operation requires one.
  - The bucket, region and an S3-compatible endpoint come from `UPLOADS_BUCKET`, `AWS_REGION` and `UPLOADS_ENDPOINT`. Credentials come from the AWS default chain.
  - `GET /uploads/:id/url` is gone: with no store behind it, a read URL could not be tied to a key the API had checked, and the article does not teach it.

  The tests used to mock the framework decorators and a fake event, so they passed while the app answered 500. They now boot the real app with `createTestApp`, run the real S3 driver and the real AWS presigner against a small fake S3 on a local port (no AWS account, no credential), and assert status, body and what lands in the bucket. `vite` is pinned to 7 in `devDependencies`, because `stone test` does not apply its decorator settings under Vite 8.

- 407f9ce: fix(create): a project scaffolded from the published starters has its .gitignore

  `npm pack` never includes a `.gitignore`, wherever it sits in a package. The published `@stone-js/starters` and `@stone-js/blog-starters` tarballs therefore had none, and a project made with `npm create @stone-js` started without one. Its initial commit (`stone init` runs `git add .` after installing the dependencies) then contained the whole of `node_modules`: 11,620 files out of 11,627 for the basic service starter.

  The two starter packages now stage each starter's `.gitignore` as `_gitignore` around a pack (`prepack` copies, `postpack` removes), and `materializeStarter` gives the file its name back, in place, for every starter including the nested ones of the monorepo starter. A starter linked from git or a local folder keeps its real `.gitignore`, which wins if both exist. A starter with no ignore file at all gets a safe default (`node_modules`, `dist`, `.stone`, `.env`, `coverage`, logs), so a project never starts without one.

  The staged copies cannot leave the working tree dirty: `postpack` removes them, `prepack` clears any a failed pack left behind, and the repository's `.gitignore` lists `_gitignore`.

  The new tests pack a starter package with the real `npm pack`, install the tarball, and scaffold a service starter, a React starter and a monorepo starter from what npm installed. Without the change the same tests fail with the missing `.gitignore`.

## 0.8.20

## 0.8.19

## 0.8.18

## 0.8.17

## 0.8.16

## 0.8.15

## 0.8.14

## 0.8.13

## 0.8.12

## 0.8.11

## 0.8.10

## 0.8.9

### Patch Changes

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3

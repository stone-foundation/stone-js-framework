# @stone-js/mcp-dev

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- 9db4d2c: feat(core): the start writes which adapter was kept and why (SJ-70)

  When several adapters are registered, the core keeps one: the only one, else the one marked `current: true`, else the alias that was requested, else the platform that was requested, else the one marked `default: true`. A developer who found the wrong adapter running had nothing to read. The selection now writes one line at the `info` level, for example `` Adapter selected: node_http, it is marked `default: true` and the requested platform "aws_lambda" matches no adapter. `` The default log level is `error`, so the line is silent until the level is `info`. An application with a single adapter has no choice to explain and writes nothing. The selection itself is unchanged, and the line says nothing about a platform: it names the alias or the platform the adapter carries, as data.

  The pilot (SJ-70) asked for the opposite of what this documents: an adapter marked `default: true` that loses to the runtime it finds itself in. That stays refused, by design: an explicit default wins over detection everywhere, because a rule that depends on where the code runs is a rule nobody can read from the code. The documentation says so in the adapters page, in the superposition page, in the README of `@stone-js/node-http-adapter` and in the adapters skill of `@stone-js/mcp-dev`: `default: true` chooses the adapter everywhere, including in a runtime where another adapter would have marked itself the default, and to run different adapters in different environments the default goes in the configuration of each environment. The skill also listed the platform before the alias; the core reads the alias first, and the skill now says so.

- 8d98cca: refactor(cli): a plugin reads the canonical command name, and `stone init --starters` is `--from`

  **`StonePluginContext.command`** carried whatever the user typed after `stone`, so `stone dev`, `stone serve` and `stone p` reached a plugin as three different words, and a plugin that compared against `'preview'` missed `stone p`. It is now the name the command is registered with: `serve` for `stone dev`, `build` for `stone prod`, `preview` for `stone p`. A word that matches no registered command (a script of the project) is passed through as typed. The JSDoc listed `'dev'`, which was never the registered name.

  `@stone-js/mcp-dev` read the typed word, so `stone p` did not publish the app context. Its `DEV_COMMANDS` is now `['serve', 'preview']`.

  **`stone init`**: `--starters <link,link>` (short form `-s`) is `--from <link,link>` (`-s` stays). `--starters` is no longer read; since the argument parser ignores an unknown flag, `stone init` now stops with a message that names `--from` rather than scaffolding from the default pack without the link. `--starter <id>` is unchanged.

  ### Breaking

  - Before: a plugin received `context.command === 'dev'` for `stone dev`. After: `'serve'`. Compare against registered names only (`build`, `serve`, `preview`, `export`, `typings`, `init`, `list`, `cache`, `test`).
  - Before: `stone init my-app --starters @stone-js/blog-starters`. After: `stone init my-app --from @stone-js/blog-starters`. With `npm create`: `npm create @stone-js@latest my-app -- --from @stone-js/blog-starters`.
  - Before: `DEV_COMMANDS` of `@stone-js/mcp-dev` was `['dev', 'serve', 'preview']`. After: `['serve', 'preview']`.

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

- a522a97: refactor(cloud-file,cache,queue,realtime,rate-limit): one key, one vocabulary, and a driver declared by factory

  The module is `@stone-js/cloud-file`, its decorator is `@CloudFile` and its blueprint is `cloudFileBlueprint`, but its key was `stone.filesystem` and its services were `storage` and `fileSystem`. The key and the services now carry the name of the module, so the key an application writes is the one the documentation looks up. The knowledge that `@stone-js/mcp-dev` serves to an agent says the same.

  A store that no built-in driver covers could only be added by registering it on a manager from a provider, which does not hold: the container is built again for every event, so what a provider registers during one event is gone for the next. A store is now declared where the others are, in the configuration, with a `factory` that is called on first use with the configuration of the entry and the container it is built in. The same `factory` works on a cloud-file disk, a cache store, a queue connection and a realtime connection, and `driver` becomes optional on each (`local` for a disk, `memory` for the other three). An entry with neither a known `driver` nor a `factory` is refused when the module registers. The `register` and `registerFactory` methods of the managers are unchanged.

  The rate limit manager is also bound as `rateLimitManager`, the name every other manager has.

  ### Breaking

  - Before: `blueprint.set('stone.filesystem', { disks: [...] })`. After: `blueprint.set('stone.cloudFile', { disks: [...] })`. The old key is not read.
  - Before: `constructor ({ fileSystem })` for the default disk and `constructor ({ storage })` for the manager. After: `constructor ({ cloudFile })` and `constructor ({ cloudFileManager })`; `fileSystem` and `storage` are no longer bound.
  - Before: the type `FilesystemConfig`. After: `CloudFileModuleConfig`.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 9f8ed31: refactor(use-view): the head names the primitives it writes, so an object is never written by default

  A head value that is an object with no string form was already left out, but the guard was written so that a static analyzer could not see it. The guards now list the primitives that have a string and hand an object that has a string form to a function that says so in its type. The same values give the same text. The platform name of the `stone check` finding about a missing adapter is guarded the same way.

- 6d1d23a: feat(mcp-dev): `stone mcp --init` installs the skills, the context file and the MCP entry for the assistant you name

  `stone mcp --init` only wrote `.mcp.json`. The skills the package ships had to be copied by hand, and nothing told the assistant which modules, scripts and rules apply to the project.

  Name an assistant and one command does all three, inside the project: `--claude`, `--cursor`, `--codex`, `--copilot`, `--gemini`, `--antigravity`, `--agents` (the neutral `AGENTS.md` and `.agents/skills/` convention), or `--all`. Each puts the server entry in that assistant's project config (merged, never replacing your own servers), copies the skills into its skills folder, and writes a context file (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/stone-js.mdc`). The context file lists your modules, adapters and scripts, the tools of this server, where the skills are and the rules that prevent the known traps. It is built from your `package.json`, your `tsconfig.json` and the framework's knowledge base, with no network. The paths follow each assistant's own documentation; Windsurf has no flag because its project-level MCP file could not be confirmed (`--agents` covers its context file and skills).

  - Your own text stays yours: the command owns one block between `stone-js:begin` and `stone-js:end` markers, keeps what is above and below it, appends the block to an existing file that has none, and refuses a file whose markers are damaged. LF and CRLF files keep their line endings.
  - Installed skills carry a stamp with the package version. A stamped skill is updated (a file you edited is kept), a folder without the stamp is skipped unless you pass `--force`, and nothing you wrote is deleted. Skills are discovered when the command runs, `references/` folders included.
  - Nothing is written outside the project, including through a symlink. The command decides everything before it writes: if any target is refused, nothing is written and the exit code is not 0.
  - Running it again changes nothing and says `unchanged`. `--dry-run` prints what it would do and writes nothing.
  - `stone mcp --init` with no assistant flag is unchanged. A word where a flag belongs (`--init claude`), an unknown option, or `--dry-run`, `--force` or an assistant flag without `--init` is now an error that names the options that exist.

- bb70f6c: fix(mcp-dev): `stone mcp` keeps standard output for the protocol, and serves tools declared with a Zod schema

  `stone mcp` is an MCP server over stdio: a client reads its standard output line by line and parses each line as JSON-RPC. Two things stood in the way.

  **The banner.** The CLI prints its signature banner on stdout before every command, and `stone mcp` was no exception. A client that spawned it read a block of logo and wordmark text (239 bytes) before the first message, which is a parse error in the best case and a server given up on in the worst. `--quiet` did not help: it silences the stderr log, not the banner.

  A command can now declare that it reserves standard output, with `reservesStdout: true` in its command options (an optional field, `false` by default). The CLI's banner hook reads that declaration, so the CLI does not need to know which command serves a protocol or which package brings it. `stone mcp` declares it, and prints nothing but JSON-RPC on stdout, under its alias `m` and with or without `--quiet`. Every other command still prints the banner, once. Third-party commands that speak a protocol on stdout can use the same declaration.

  **The configuration merge.** `stone.config.mjs` is merged into the builder defaults, and the merge rebuilt every object it met as a plain copy of its own properties. An instance of a class came out of it as a plain object: its data, without its prototype. A Zod schema in a tool's `inputSchema` (`mcpDev.tools`) therefore reached the MCP SDK as "an unrecognized object", and `stone mcp` refused to start with `inputSchema must be a Zod schema or raw shape`. The merge now rebuilds plain objects and arrays only, as before (objects merge recursively, arrays concatenate), and hands everything else over as it is. A schema, a validator or a client declared in `stone.config.mjs` reaches the code that reads it unchanged.

  The new tests run the shipped CLI in a real project directory: they send `initialize`, `tools/list` and `tools/call` to `stone mcp` over stdin, check that every byte on stdout is a JSON-RPC message, and call a tool declared with a Zod schema in `stone.config.mjs`. They need the built packages (`pnpm run build:ci`, or `pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build`).

- 728e6e6: feat(mcp-dev): the assistant is told what models get wrong with Stone.js, as a never X, always Y list

  Models do not know Stone.js yet, so they write the API they expect: `event.get('body')` for the request body, a route on the application class, a service injected by type. Each of these compiles or boots and then fails somewhere else, with no message that names the cause. The context file `stone mcp --init` writes explained the framework and had no list of these traps.

  There is one now, in one data module, `src/pitfalls.ts`: at most fifteen entries, the likeliest first, each `{ id, never, always, why, evidence }`. `never` and `always` are one line each, and `evidence` names the source or the test that proves the rule. The entries are:

  - `event.get(key)` is a field named `key` (route params, body, query, metadata), not the request: use `getBody()`, `getParam()`, `getHeader()`, `getCookie()`, `getUser()` and `query`.
  - A route declared on the `@StoneApp` class, or on a class without `@Controller()` or `@EventHandler()`, is never registered and answers 404.
  - A service is injected by destructuring a registered alias, not by type: a parameter property keeps the container and fails at its first use, and `@Service()` without an alias registers no name.
  - Each name has one home (`StoneApp` in the core, `Controller` and `Get` in the router), and there is no `@Inject()`.
  - No `reflect-metadata`: the decorators keep their data on `Symbol.metadata`.
  - Tests run with `npx stone test`, not bare `vitest`, and `experimentalDecorators: true` stays in `tsconfig.json` for the checker while the runner turns it off for esbuild.
  - An application needs an adapter, there is no server to write, and the files under `app/` are discovered by their exports, so an unexported class is never registered.
  - A test boots the application with `createTestApp()`, because a handler called by hand passes where the kernel answers 500.
  - A bare value answers 200, and an object with a `statusCode` is read as response options, so `{ statusCode: 201, body }` answers an empty 201.
  - No state between events, the route option is `validation` (not `validate`), the validated value is read with `getMetadataValue('validatedBody')`, a configuration bucket is not replaced with `set('stone.i18n', { ... })`, and a function-form handler never receives the container.

  Three readers draw on that list and on nothing else, so they cannot drift: the **Pitfalls** section of the context file (inside the managed block, never outside it, and not duplicated when the command runs again), the `stone_best_practices` tool (which now returns `{ pitfalls, text, conventions }`: the entries, the same text the context file carries, and the framework conventions that are not a trap), and the Pitfalls section of `stone_brief`. `stone_search` finds them too, and the instructions the server hands the assistant when it connects tell it to call `stone_best_practices` before it writes code. The best practices that became pitfalls moved there, so a rule is stated once.

  The `stone-js` skill points to the list instead of repeating it. Writing it showed that the skills taught two of the traps: the minimal app put `@Get` on the `@StoneApp` class (which answers 404) and read the request with `event.get('body')` and `event.get('params').id`, and it said never to use `experimentalDecorators` although the starters need it for the checker. The `stone-js` and `stone-js-routing` skills now show an application that boots and answers.

  The list is tested like the code it describes. Every `evidence` path must exist. Each rule that a running application can show is run on one, on the real kernel, router and container (`event.get('body')` returns the field named `body`, a route on the application class answers 404, a parameter property answers 500, `{ statusCode: 201, body }` answers an empty 201, and so on), and the two that need `@stone-js/validation` are listed as proven by its source. The generated context file contains every entry word for word, running `stone mcp --init` again does not duplicate the block, and no entry contains a dash.

  `@stone-js/mcp-dev` gains `pitfalls`, `renderPitfalls` and the `Pitfall` type, and `KnowledgeBase` gains `pitfalls`.

- 3d78f39: fix(mcp-dev): `stone_routes` lists the routes of controllers, the snapshot keeps what a route declares, and a tool with a JSON Schema starts

  An agent that asks `stone mcp` about an application was given an answer that looked complete and was not.

  **Routes.** A route declared with `@Controller` and `@Get`, `@Post` and the other method decorators is stored as a group with children. `stone_routes` returned that tree as it was: the children had no handler (`unknown`), a path relative to their controller (`/tasks` instead of `/api/tasks`, the router prefix ignored), and the snapshot written by `stone dev` had replaced every child's methods, action, middleware and options with `[max-depth]`. `stone_app` counted route groups as routes.

  - `stone_routes` now flattens definitions the way the router does and returns one entry per method and path: the full path (router prefix and controller path applied), the merged name, the handler as `Class@action`, the middleware of the router, the controller and the route in the order they run, and the route options (validation, rules, bindings and what other modules add). A route with several paths or methods is listed once for each. What could not be flattened (a group that contains itself, a nesting deeper than 64 groups) is listed as a note, never dropped.
  - `stone_app` counts routes, not groups.
  - Options named like a secret (`auth`, `authz`, `apiKey`, `token`, and so on) still show `[redacted]`, so a route's own `auth` option is not readable through the tools.

  **Snapshot.** `.stone/app-context.json` was cut at a nesting depth of 6, which a controller's routes exceed. The cap is now 32 levels, 20 000 nodes per entry and 2 000 characters per string, circular references are marked instead of followed, and every cut is recorded under `truncated` in the snapshot and listed by `stone_describes`. Nothing is cut silently.

  **Which application.** `stone_describes` called `stone_kernel`, `stone_commands`, `stone_adapters` and `stone_config` "accurate" when the answers came from a console boot, although the kernel's event handler and the adapters differ by platform. It now separates `platformIndependent` (`stone_routes`, `stone_providers`, `stone_key_routes`, which a console boot and a server boot answer identically) from `platformDependent` (each with the reason it differs). The tools also read the snapshot on every call, so a session that started before the first `stone dev` sees it without restarting `stone mcp`.

  **Environment.** `stone_app.env` is the `stone.env` the application resolved, which is the framework default `production` unless the application or the CLI sets it, so it can disagree with `NODE_ENV` under `stone dev`. The snapshot now also records `nodeEnv`, the `NODE_ENV` of the process that wrote it, and `stone_app` shows both. Making `stone.env` follow `stone dev` is a change to the CLI, not to this package.

  **Tools with arguments.** A tool declared in `stone.config.mjs` with an `inputSchema` written as JSON Schema stopped `stone mcp` before the handshake (the MCP SDK accepts only a Zod shape and threw while the server was being built), so the agent's client reported `Connection closed`. `inputSchema` may now be a Zod shape or a JSON Schema object, its arguments are announced to the client and validated before the handler runs, and a schema that is neither makes `stone mcp` fail with an error that names the tool.

  **Knowledge base.** The text the agent reads was corrected against the code. It no longer advises keeping state in a module-level singleton or a shared scope (the framework keeps no state between events, and what must outlive one belongs to a store or driver the application chooses), no longer says never to enable `experimentalDecorators` (starters set it for typing while the runtime uses the 2023-11 semantics), lists every published package (20 were missing), and no longer reports notifications and rate limiting as planned gaps although both ship. A test compares the module list with the workspace and fails when a package is added without being listed or a gap names a package that ships.

  The new tests boot a real application on the real kernel, publish its snapshot, and compare what the tools say with what the kernel answers. To run them, this package now has `@stone-js/http-core`, `@stone-js/node-cli-adapter`, `@stone-js/node-http-adapter`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

- f776e8e: fix(mcp-dev): the development tool no longer enters the browser bundle (SJ-67)

  `stone dev` joins a generated module, `plugins/mcp-dev-context.mjs`, to the modules of every entry the build writes, and that module imports `@stone-js/mcp-dev` to publish the running application's configuration. The entry a browser loads is one of those entries. The package is a Node tool (it reads and writes files, spawns processes and speaks MCP over a pipe) and had no `browser` export condition, so a bundler followed the import into all of it: the client entry of a React application loaded `node:path` and `node:fs`, and the application died before its first render with `(0, import_node_path.join) is not a function`. A production build of the same entry could not even be bundled, because the import reached `@stone-js/cli`, Vite and a native binary.

  Two changes, one for each way the import can reach a page:

  - `@stone-js/mcp-dev` has a `browser` export condition that resolves to `dist/browser.js`, an inert stand-in built from `src/browser`. It exports `publishAppContext`, the one name an application's own modules can reach, and it does nothing: no file is read or written, and nothing of the Node build is bundled. This is the same pattern as `@stone-js/node-http-adapter` and `@stone-js/node-cli-adapter`. The types are the same for both conditions, and the public surface (`api/mcp-dev.api.txt`) does not change.
  - `@stone-js/mcp-dev` is added to the default list of `stone.builder.browser.excludedModules`, next to the server adapters. The browser build of `@stone-js/use-react` removes the import from the generated module before a bundler sees it, so a development tool is not in a page at all, not even as a stand-in. A list you write yourself is added to the default one, as before.

  A real `stone dev` of a React and browser project that depends on `@stone-js/mcp-dev` now loads no Node builtin in its client entry. A bundle test resolves the package through its `exports` with the `browser` condition and fails if the bundle imports a Node builtin, the MCP SDK or the CLI.

- 2211ba5: feat(mcp-dev): `stone check` validates the Blueprint and the project without starting anything, and says what to do about each finding

  `stone check` assembles the application the way `stone dev` does, with one difference: the adapter that is resolved at the end does nothing, so no port is bound and no event is read, whatever the application's adapters are and even when it has none. The configuration it resolves, the error that stopped it (if one did) and the project's own files (`package.json`, `tsconfig.json`, the Vitest config, the sources) are then checked by a pure function, `check(snapshot, project)`, and every finding is written to be acted on by a person or by an assistant:

  ```
  error  STONE_CHECK_NO_ADAPTER
    The application registers no adapter, so nothing can start it: an adapter is what turns a platform's events into Stone.js events.
    where: stone.adapters
    fix:   Add the adapter of the platform you run on, for example `@NodeHttp()` from `@stone-js/node-http-adapter` on the application class (or `nodeHttpAdapterBlueprint` with `define*`).
    docs:  /docs/foundations/adapters
  ```

  - `stone check` prints that text. `stone check --json` prints one JSON document on stdout and nothing else (whatever the build or the application prints goes to stderr), shaped by `check.schema.json`, which the package ships and exports as `@stone-js/mcp-dev/check.schema.json`. `--strict` counts warnings as errors.
  - The exit code is 0 when the application passes, 1 when it has an error (or a warning under `--strict`), and 2 when the check could not run. The JSON document says why in that case.
  - Sixteen finding codes, all stable (`STONE_CHECK_...`), plus `STONE_CHECK_COULD_NOT_RUN` for a check that did not run: no adapter, several adapters and no default, a misspelt `stone.*` key with the key that was meant, a route option that nothing reads (`validate` for `validation`), a route definition with no `path` (the router drops it and its children without an error), a module installed and never turned on, the duplicate route, the route with no handler, the missing event handler and the legacy decorator that the framework refuses at start, any other start failure, a note that some checks were skipped because the application could not be assembled, decorators with no `experimentalDecorators` in `tsconfig.json`, Vitest run directly on decorated code, `reflect-metadata`, and a project with no `test` script. Each names where it is, the one thing to change, and the documentation page.
  - The MCP server offers the same checker as the tool `stone_check`. It answers from the configuration the running application published (`stone dev`), and says what to run when none was.
  - `describeApp` and `listRoutes` are now exported, so that the snapshot and the route listing the tools use are the ones the check uses.
  - `bootForCheck` does not change the list of modules it is given.

- f3cb79c: docs(mcp-dev): the `stone-js` skill no longer tells an agent to never enable `experimentalDecorators`

  The skill said "Never use `reflect-metadata` or `experimentalDecorators`" and listed enabling the flag as an anti-pattern, while every starter sets `experimentalDecorators: true` in `tsconfig.json`. An agent that followed the skill removed the flag and the project stopped compiling (`TS1241` and `TS1270` on `@Get(...)`), because the published decorator signatures are the legacy `MethodDecorator` shape on purpose. The runtime is TC39 2023-11 either way. The skill now says exactly that: keep the flag for the type checker, never add `reflect-metadata`, and run tests with `stone test` or, in your own Vitest config, with `decoratorSemantics` from `@stone-js/testing/vitest` (plus `server.deps.inline: ['@stone-js/']`, which `stone test` also sets). It also says what was checked: the published 0.8.20 packages pass on Vite 6.4.6 and 7.3.8, and fail with the same `SetupError` on Vite 8, which ignores the `esbuild` option. `CONTRIBUTING.md` carried the same sentence and is corrected too. No behaviour changes.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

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
- Updated dependencies [e3eaa2d]
  - @stone-js/cli@0.8.20
  - @stone-js/core@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/cli@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/cli@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/cli@0.8.16
- @stone-js/core@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/cli@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [311d395]
  - @stone-js/core@0.8.14
  - @stone-js/cli@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/cli@0.8.13

## 0.8.12

### Patch Changes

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

## 0.8.10

### Patch Changes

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

## 0.8.9

### Patch Changes

- fe49d7e: Correct the MCP knowledge base so shipped queue, cache, i18n, realtime, and cloud-file modules are no longer reported as planned gaps, and guard the list against future workspace drift.
- e149263: fix: `.mcp.json` launches the CLI through `npx`, and vendor cycles stop flooding the build

  - **`@stone-js/mcp-dev`**: `stone mcp --init` wrote `{ "command": "stone", "args": ["mcp"] }`. Since `@stone-js/cli` is a project dev dependency, the bare `stone` only resolves with a global install, so the server an agent spawned failed with ENOENT on a normal project. The entry now goes through `npx`, which finds the project-local binary first and a global one otherwise.
  - **`@stone-js/cli`**: circular-dependency warnings coming from `node_modules` are now filtered on every build path, not just one. A React app bundles its dependencies into the SSR build (`ssr.noExternal`), so reaching the MCP SDK printed around twenty warnings from `zod` and `zod-to-json-schema` on an otherwise successful build, which reads as a failure. Cycles in your own code still warn, because those are actionable.
  - **`@stone-js/config-source`**: the optional `js-yaml` peer floor moves to `^4.3.1`, the patched line for the quadratic-CPU advisory.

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

- 298cff2: Publish the arguments every dev tool reads, so an agent can actually pass them.

  No tool declared an `inputSchema`, so each one was advertised as taking no arguments and the MCP
  client dropped them before sending. Five handlers read arguments and all five received `{}`:
  `stone_search` answered `[]` for every query, making a fully populated knowledge base look empty,
  while `stone_concept` and `stone_config` always fell into their "list everything" branch and the
  report tools opened issues titled `Bug report` with an empty body. The handlers were right; the
  advertised contract was not, and the documentation described the arguments the code never published.

  `zod` is now a declared dependency rather than a transitive one, `inputSchema` is typed as a Zod
  shape instead of a loose record, and a tool without one is registered with no schema at all rather
  than an empty one.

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
  - @stone-js/core@0.8.9

## 0.8.8

### Patch Changes

- d5bee74: docs(mcp-dev): centre the setup on `npx stone mcp --init`

  The README told you to start the server yourself, which does nothing useful for a stdio transport: the agent spawns its own child process and talks to it over that process's stdin/stdout, so a server launched in a terminal has no channel to the agent. Setup is now the single `--init` command, with the manual run documented only as a way to read the stderr logs while debugging.

  Commands are shown as `npx stone …` since `@stone-js/cli` is a project dev dependency, and the alternative (a global install) is stated.

  Also removes `stone_docs` from the documented tool list and from the Agent Skills: that tool does not exist, so an agent following the skills was calling a name the server never advertised.

  - @stone-js/core@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5

## 0.8.4

### Patch Changes

- 01db442: Refine the Continuum wording in the framework knowledge base: "an application is not an artefact
  but an act" (aligning with the manifesto and the docs).
  - @stone-js/core@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1

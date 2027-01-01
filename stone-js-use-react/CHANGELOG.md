# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- e7be925: fix(use-react): the built server no longer serves its own bundle

  `stone build` writes the client and the server into the same `dist/` folder, and the built server serves that folder. So `/server.mjs`, the chunks it loads (`/assets/server-*.mjs`) and their source maps were downloadable from the application that runs them: the source of the routes, the validation and everything bundled with them, to anyone who asked.

  The server build names its output and writes nothing else, so the generated server entry now tells the static file middleware not to serve those names. It adds them to `stone.http.files.ignore` instead of setting it: a static root the application chooses with `stone.http.files.rootDir` still wins (and the bundle is still not served if the root is the project), and an `ignore` list of its own adds to ours. The build layout is unchanged, so `node dist/server.mjs`, Dockerfiles and `stone preview dist/server.mjs` keep working.

  In `@stone-js/http-core`, the static file middleware gains `stone.http.files.ignore`: paths or patterns (`*` within a path segment, `**` across segments), relative to the root unless absolute, compared case-insensitively against the file the request resolved to (so `/./server.mjs`, `/assets/../server.mjs` and `/SERVER.MJS` are the same file as `/server.mjs`). It also stops serving dotfiles (`.env`, `.git/`, `/.well-known/`), unless `stone.http.files.download.dotfiles` is `'allow'`. They were already refused by the response, but as a `500` that carried the headers of the file it refused (its name, its tag and its date). They are now a plain `404`.

  If you deploy today: a request for `/server.mjs`, `/assets/server-*.mjs` or any of their `.map` files is now a `404`, and so is any path with a segment that starts with a dot. Nothing else changes: the page, its stylesheet and script, the rest of `dist/` and your routes are served as before. Known limit: `/.well-known/` was not served before either (the response refuses dotfiles by default); to serve it set `stone.http.files.download` to `{ dotfiles: 'allow' }`.

  The new tests build a mixed application with the real `stone` binary, start the built server from the project root and from `dist/`, and request every file of `dist/` (the server's own, under other spellings of their paths, and the client's); the middleware's rules are tested on a real folder.

- a5dd947: fix(router): a custom not-found page answers 404, not 500

  An application that declared an error page for `RouteNotFoundError` answered `500` to a URL nobody had declared. Without the page, the same request answered `404`.

  The router's own error handler matches `RouteNotFoundError` by name and knows the answer is `404`. An error page is registered under the same name, so it replaces that handler, and the React error handler then reads the status off the error. `RouteNotFoundError` carried none, so it was taken for an internal error. A wrong method had the same effect: a page declared for `MethodNotAllowedError` answered `500` instead of `405`. Robots, caches and monitoring all read that status, and the body of the page said "not found" while the status said the server had failed.

  `RouteNotFoundError` now declares `statusCode = 404` and `MethodNotAllowedError` declares `statusCode = 405`, the way `AuthorizationError` declares `403` and a rate limiter's error declares `429`. A handler that reads the status off the error, the React one included, now answers what the router's own handler does. The declaration is a `number`, so a subclass can still stand for another status.

  Nothing else changes. An error with no status is still a `500`, an error that declares one still answers it, and a page that sets its own status with `@PageStatus` still wins.

  The new test boots a real server-rendered application (the kernel, the router, the Node HTTP platform and the React error pages), asks for an unknown URL and for a wrong method, and checks both the status and the body the custom page rendered. To run it, `@stone-js/use-react` now has `@stone-js/testing` and `@stone-js/node-http-adapter` as development dependencies.

- e9335f1: fix(node-http-adapter,use-react): the address an application declares is the address that is bound, announced and crawled

  Reported on the website, whose server declares `@NodeHttp({ default: true, url: 'http://127.0.0.1:8080' })`: the address "is not taken into account". The declaration itself was honoured (a built server bound exactly `127.0.0.1`), so the report is not about the blueprint. It is about what happens around the bound address, and three places did not follow it.

  **`stone build --ssg` crawled `localhost` whatever the server declared.** The crawler took the port from the server's announcement and the host from `stone.adapter.url` in the CLI's own blueprint. The CLI never evaluates the application and its current adapter is the console one, so that value is always the default `http://localhost:8080`. A server bound to `127.0.0.1` was therefore crawled at `localhost:<port>`, which is `::1` first on an IPv6-first machine where nothing listens: the build failed with `fetch failed` against a healthy server. Measured on the website with `NODE_OPTIONS=--no-network-family-autoselection`, which removes the second chance on the other address family: `SSG failed to reach the SSR server at http://localhost:8123/blog`, and after the fix 138 routes pre-rendered against `127.0.0.1:8123`. The crawler now reads the whole announcement (scheme, host, port), through terminal colour codes, IPv6 brackets and a protocol-default port. The CLI default remains only as the fallback for a server that announces nothing.

  **An IPv6 address could not be declared.** `new URL('http://[::1]:8080').hostname` is `[::1]`, and the brackets went to `server.listen`, which asked `getaddrinfo` to resolve a host called `[::1]`: the application died at start with `ENOTFOUND`. The same brackets kept `[::]` from being recognised as "every interface". `HOST=::` and `HOST=::1` were read and silently changed nothing, because a URL's `hostname` setter ignores an unbracketed IPv6 address.

  **The announcement did not say where the server answers.** Port `0` ("any free port") was announced as `:0`. A server bound to `0.0.0.0` (what `PORT` alone selects) was announced as `localhost`, which is not reachable where `localhost` is `::1` first, since `0.0.0.0` answers IPv4 only: it now says `127.0.0.1`. And the scheme came from the URL rather than from `isSsl`, so a URL written `https:` on a plain server announced `https://`.

  Not changed, by design: `stone dev` and `stone preview` for a React application run Vite's own servers, not the Node adapter, so `url` does not apply to them. They are configured under `vite.server` and `vite.preview` in `stone.config.mjs`. The README of the adapter now says so, next to the rules for where the server listens (a declaration wins, `PORT` and `HOST` apply only to the default).

  Behavioural tests open real sockets (a declared IPv4 address, IPv6 literals, port 0, the wildcard, the scheme) and the crawl test runs a real server, a real child process and a real `fetch` with the second address family disabled. Each fails on the previous code.

- 70d5edb: fix(use-react): `stone dev` serves the environment script where the build does, answers an unknown script with a 404, and sees a page added while it runs

  Three things went wrong in the development server of a React application.

  - **The environment script was a 500 at the address the built application uses.** The build writes `dist/env/environments.js` and names `/env/environments.js` in the page. `stone dev` kept its copy at `.stone/environments.js` and named a relative `environments.js`, so a page that names the script itself (a `head()` that adds it, a hand-written template) worked built and failed in development. The script is now written to `.stone/env/environments.js` and named `/env/environments.js`, the same as the build. `stone dev` no longer writes `/environments.js`, an address that never existed in production.
  - **An address ending in `.js`, `.ts`, `.tsx`, `.mjs`, `.jsx` or `.mjsx` that is not a file was a 500.** The plugin that strips the excluded modules read every such address from disk before checking it exists, so a mistyped `<script src>` ended in `ENOENT` and Vite's error overlay. It now leaves what is not a file to Vite, and the server answers 404: the script is not there. Any other address is unchanged, so a deep link of the application still gets the application shell.
  - **A page added while `stone dev` runs was not found until it was restarted.** The entry point collects the application with `import.meta.glob`, and the application folder is outside the Vite root, so nothing watched it for new files. The server now watches the folder the glob starts from (`app` by default, the folder of `stone.builder.input.all` otherwise), and a new page is collected, with a reload, as it is saved.

  An application that links `/environments.js` by hand in development should link `/env/environments.js`, which is also the address that works once it is built.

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

- ea807fa: refactor(api): three internals leave the public barrel

  `internalUseReactBlueprint`, `internalUseReactNativeBlueprint` and `STONE_BRAND_COLOR` were exported from the package index although nothing outside the package may rely on them: the first two assemble the package's own blueprint, the third is the CLI banner's colour. They are no longer reachable from the package entry point.

  ### Breaking

  - Before: `import { internalUseReactBlueprint } from '@stone-js/use-react'`. After: not exported. Merge `useReactBlueprint`, or declare the options you need.
  - Before: `import { internalUseReactNativeBlueprint } from '@stone-js/use-react-native'`. After: not exported. Merge `useReactNativeBlueprint`.
  - Before: `import { STONE_BRAND_COLOR } from '@stone-js/node-cli-adapter'`. After: not exported.

- 23d332c: refactor(core): `@Stone` and `defineStone` are deprecated, and no starter, example or page teaches them

  `@Stone` and `defineStone` are pure aliases of `@Service` and `defineService`: same behaviour, same options. Two names for one thing is what the freeze removes. Both stay exported and are marked `@deprecated` with the replacement named; they are removed in 1.0.0. The `@Stone` JSDoc also showed an `@Injectable` example that does not exist; it is replaced.

  The starters, the lab, the `@stone-js/use-react` README and the documentation now use `Service` and `defineService`.

  ### Breaking

  - Before: `@Stone({ alias: 'users' })` and `defineStone(UserRepository, { alias: 'users' })`. After: `@Service({ alias: 'users' })` and `defineService(UserRepository, { alias: 'users' })`. The old forms keep working until 1.0.0.

- ea807fa: refactor(use-react): `StoneLink` loses its dead `defaultNav` prop, and `to` is deprecated in favour of the route name

  `defaultNav` was declared on the props and read nowhere, so passing it did nothing except hand an unknown attribute to the anchor. It is removed, and the compiler now rejects it. `to` (a path, or a named route as an object) says two things in one prop; it is marked `@deprecated` and keeps working. Point a link at a route with `name` (plus `params`, `query`, `hash`), or at an address with `href`.

  ### Breaking

  - Before: `<StoneLink to='/about' defaultNav>`. After: `<StoneLink name='about'>` (or `href='/about'`); `defaultNav` does not exist.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 8f037b8: fix(use-react): a page written with `definePage` shows up when the views are lazy

  Views are lazy by default (`stone.builder.lazy` is `true`). For a page written with the imperative API (`definePage`, `definePageLayout`, `defineErrorPage`, `defineAdapterErrorPage`), the lazy registry the build writes loaded the view file and returned the blueprint the file exports, instead of the module the blueprint holds (the factory or the class you wrote). A blueprint is not a component, so the runtime found nothing to render and fell back to an empty `<div></div>`, without an error.

  What you saw, with the standard imperative starter and no change to it:

  - In a client-side build, a blank page. The same build with `lazy: false` showed the page.
  - In a server-rendered build, the page appeared, then disappeared as soon as the client took over (React reported a hydration mismatch, error #418).
  - A layout or an error page was silently skipped for the same reason.

  Each lazy entry now loads the view file and reads the module off the blueprint at the place the eager registry reads it from, for pages, layouts, error pages and adapter error pages. The blueprint is all a view file has to export: the factory or the class does not need to be exported. Pages written with decorators were not affected and are unchanged.

  If a build of yours looked blank and you turned lazy loading off to get around it, you can turn it back on.

- e9335f1: fix(node-http-adapter,use-react): a declared url always wins, https means https, and a silent server can still be pre-rendered

  Three anomalies left over from the declared-address work, each reproduced against the previous code and each now pinned by a test that opens real sockets.

  **`PORT` overrode an explicit `url` that spelled the default.** The adapter told "declared" from "defaulted" by comparing the value with `http://localhost:8080`, so an application that wrote `url: 'http://localhost:8080'` said exactly what it meant and was overruled by `PORT` and `HOST` anyway. The default is no longer written in the blueprint: a `url` that is there is a declaration, whatever it spells, and the adapter resolves `http://localhost:8080` (and `PORT`, `HOST`) only when there is none. It holds on both paths (`@NodeHttp({ url })` and `blueprint.set('stone.adapter.url', ...)` in a configuration hook). The documented default does not change, and an application that declares nothing behaves as before: `PORT` alone still binds every interface. `url` is now typed optional on `NodeHttpAdapterAdapterConfig`, and `resolveListenUrl` takes `string | undefined` (`undefined` meaning nothing declared). A `url` written as `undefined` declares nothing, so `url: process.env.PUBLIC_URL` leaves the platform in charge where the variable is not set.

  **An `https` url without `isSsl` served plain HTTP, silently.** Whoever followed the URL got a protocol error from a server that looked healthy, with nothing in any log. When `isSsl` is not set, an `https` URL now makes the server TLS if `server` holds the material for it (`key` and `cert`, a `pfx`, a `SNICallback` or a `secureContext`). Without that material the server stays plain HTTP, as before, because the URL may be the public address of a server behind a proxy that terminates TLS, and it logs one warning at start saying so and how to get HTTPS. An explicit `isSsl: false` with an `https` URL logs the same warning, and an explicit `isSsl` still decides in both directions. The announcement keeps saying the scheme the server really speaks.

  **`printUrls: false` and `stone build --ssg`.** The adapter already kept its word when `printUrls` was `false` (a test now pins it). What broke was the build: it learns where to crawl from the announcement, so a silent application made it wait out its timeout and then crawl the CLI's own default `http://localhost:8080`, which is not where the application declared itself to be. The same happened to an application left at the default log level, which only shows errors, and so never printed the line at all. `stone build --ssg` now starts the server it crawls with `STONE_PRINT_URLS=true` in that process's environment, and the adapter writes the announcement to the standard output when it is asked that way, whatever `printUrls` and the log level say. Nothing else changes: the same application started any other way stays as silent as it was written. Checked end to end on a real application declaring `printUrls: false` and `url: 'http://127.0.0.1:0'` at the default log level: 307 ms, route pre-rendered against the address the server chose.

  Behaviour an existing application can notice, and it is only these: an application that writes `url: 'http://localhost:8080'` (or any `getString('BASE_URL', 'http://localhost:8080')` fallback) is no longer moved by `PORT` and `HOST`, which is the point of declaring it; an application that wrote an `https` URL, left `isSsl` unset and put a key and a certificate in `server` now serves HTTPS instead of ignoring them.

  Also in use-react, with no behaviour change: the lazy-pages generation asked the CLI whether the project is declarative once per export of every view, and each answer reads and parses the files of the application. The answer does not depend on the view or the export, so it is now asked once, and only when there is a view to read.

- 6e7d350: fix(use-react): excluded-module removal only rewrites code, never the text that mentions it

  `removeImportsVitePlugin` removes the imports of the modules listed in `browser.excludedModules` and rewrites every use of what they imported (`Http.get()` becomes `{}`, `new Http()` becomes `{}`, a bare `Http` becomes `{}`). It did so with regular expressions over the raw source, so it also rewrote text that only _names_ a removed identifier: a string (`'see Http.get() for details'` turned into `'see {} for details'`), the text of a template literal, a comment, a regular expression, JSX text. A documentation page that shows code samples came out with its samples gutted, and a sample that included an `import ... from` line had that line deleted and every identifier it declared rewritten across the whole file.

  The plugin now asks the parser what is code. Strings, the text of template literals (not the `${ ... }` expressions inside them, which are code and are still rewritten), regular expression bodies, comments and JSX text, attribute strings included, are set aside before the rewrite and put back, byte for byte, after it. Module specifiers stay readable to the rewrite, so the import and the dynamic `import('module')` are removed as before.

  For code, the output is the one it always was. Over 920 real source files of this repository, each treating every `@stone-js/*`, `react`, `vite` and `node:` import as excluded, the output is identical to the previous implementation's once the text of strings, templates, comments and JSX is made neutral. One thing does change for code: a call whose string argument holds a `)` (`Http.get('/a)b')`) used to be cut at that parenthesis and left a stray `b')`. It is now replaced whole.

  A file that does not parse is left as it is and a warning names it, rather than rewritten from a guess about what is code. A file that imports none of the excluded modules is not parsed at all.

  `@stone-js/cli` gains `maskNonCode(source, fileName)`, which returns the source with everything that is not code replaced by placeholders, and a `restore` function that puts the text back. It is what the plugin uses, and a build plugin that rewrites source text can use it the same way. It reads the file with the `typescript` parser the CLI already depends on, so no dependency is added.

- 6e7d350: fix(use-react): excluded-module removal reads every form of import, and the extent of every call, from the syntax tree

  `removeImportsVitePlugin`, which removes the modules of `browser.excludedModules` from the browser bundle, found imports and calls with regular expressions over the source. Three shapes of code defeated them, and each one broke the browser build or the page at run time.

  - **A namespace import crashed the plugin.** `import * as All from 'mod'` recorded the whole clause, `* as All`, as the name to rewrite, and the plugin threw `Invalid regular expression: /new\s+* as All.../`. The import is now removed and `All` is rewritten like any other removed name (`All.method()`, `All.value`, a bare `All`, `@All.Dec()`).
  - **An aliased import left its uses behind.** `import { Another as Renamed } from 'mod'` recorded `Another`, so the import was deleted and `Renamed.create()` stayed, a ReferenceError in the browser. A name `Another` that the file never had was rewritten instead. The local name, `Renamed`, is now the one that is recorded and rewritten, and the name it was exported under is not touched. The same goes for `import Default, { A as B }`, `import Default, * as NS`, and a file with several import statements of the same module: the plugin kept only the names of the last named import, so the first one's uses stayed.
  - **A dynamic import was cut at its first `)`.** `import('mod').then(() => {})` left `{} => {})`, a syntax error. The call and everything chained to it (`.then(...)`, `.catch(...)`, `.finally(...)`, `?.`, `.default`, parentheses) are now replaced whole by `{}`, the value the plugin gives any removed call. `await`, `return`, an assignment stay around it. Where a bare `{}` would be read as a block, the replacement is written to parse: `() => import('mod')` becomes `() => ({})`, and a statement that starts with it and goes on (`import('mod').then(a) || b()`) becomes `0, {} || b()`.

  The same reading removes the forms the plugin used to leave in place: `import 'mod'` (a side-effect import), and `import Default, { A }` or `import Default, * as NS`, which the old pattern did not match. A bare `import('mod')` with nothing chained to it is replaced too, and a file that only has a dynamic import of a removed module is now rewritten. An `import type` is left alone, since it is erased with the types before the bundler sees it; `import { type X, Y }` is removed and `Y` rewritten, `X` is not.

  Found on the way, in the same code, and fixed with it:

  - A call whose arguments hold parentheses was cut at the first `)`, like the dynamic import: `Http.get(url(a(b)))` came out `{}))`, `new Http(opts(1))` came out `{})`, a decorator `@Dec({ a: f(1) })` left `)`. Calls are now replaced whole, and the parentheses are counted on code only (strings, templates, comments and JSX text are already set aside).
  - A bare decorator (`@Dec`, no parentheses) of a removed module became `@{}`, a syntax error. It is removed like `@Dec()`.
  - A name was also matched at the end of another one: `MyHttp.get()` became `My{}`, `$x.go()` became `${}`. A name is now matched as a whole identifier, `$` included, and a name that holds `$` no longer breaks the pattern.
  - A module given as a string was used as a regular expression (`'a.b'` matched `aXb`), and one given as a `RegExp` had to match between two quotes. A string now names a module exactly, and a `RegExp` must match the whole name of the module.

  Four more shapes produced code that did not parse, or rewrote a name that was not an import. They are fixed in the same reading:

  - **A removed name used as a type came out as `{}<A, B>`.** `next: Next<A, B>`, `x: Removed`, `x as Removed`, `typeof Removed`, `ReturnType<typeof NS.make>`, `NS.Type<string>`: the whole type reference, type arguments included, is now `{}`. A removed name in an `implements` clause, or in the `extends` clause of an interface, is dropped (the clause goes when nothing is left, a comma goes with the name it followed). A class that `extends` a removed base keeps `extends {}`, as it always did. A plain import that is only used as a type stays harmless.
  - **A removed call at the start of a statement left `{}` and a chain behind it.** `process\n  .on('exit', done)` came out `{}\n  .on('exit', done)`, which does not parse. The chain that hangs on the call now goes with it (`.on(...)`, `[i]`, `(...)`, `!`) and the statement becomes `{}`; when the statement goes on after the chain it becomes `0, {} || fallback()`, which cannot join the line before it. An arrow function whose body is such a call stays a function that returns a value. A statement that is the body of an `if`, an `else`, a `do` or a loop takes its own semicolon with it, so `if (a) x.go(); else y()` does not become `if (a) {}; else y()`.
  - **A property or a method named like a removed import was rewritten.** With `join` imported from `node:path`, `list.join(',')` and `async join () {}` became `list.{}` and `async {} ()`. A name is now rewritten only where it is read: a property after a dot, a member or key in a declaration, a label, an enum member and the key of a destructuring pattern are not references, and a name that a parameter, a variable, a function, a class or a `catch` binding declares again around the use is another binding. A shorthand property `{ join }` does read the binding and becomes `{ join: {} }`. A JSX tag (`<Removed />`) is left as it is.
  - **`export { X } from 'mod'`, `export { X }` of a removed name and `export * from 'mod'` were left alone or broken.** A re-export of a removed module and the export of a name a removed import brought in become `export const X = {}`, so a file that imports `X` from the barrel still builds and gets the same value a removed call gets. `export * from 'mod'` is dropped, a type-only export stays.

  A rewrite that does not parse is never returned: the plugin warns and leaves the file as it was, as it does for a file that does not parse.

  For code that holds none of these shapes, the output is what it always was, byte for byte: the plugin's characterization cases are untouched, apart from three pins that recorded the defects above (an aliased import, a dynamic import with `.then`, a mocked file). Over the 996 real source files of this repository that import a `@stone-js/*`, `react`, `vite` or `node:` module (each treated as excluded), the old plugin produced output that does not parse for 472 of them and the new one for none; 524 outputs differ, 472 of them from an old output that did not parse, 41 from valid to valid (an `implements {}` clause dropped, a `'../options/{}'` module path that the old pattern corrupted, an `import('x')` the old pattern missed) and 11 from a file left alone to a file with the re-export of a removed module replaced. None went from valid to invalid.

  `@stone-js/cli` gains `removeModuleImports(source, fileName, isRemoved)`, which does all of the above on the syntax tree, and `parseSource`, the clean parse that `maskNonCode` and `findClassDecoratorNames` already shared. It reads the file with the `typescript` parser the CLI already depends on, so no dependency is added. It returns the source itself when there is nothing to remove, and `undefined` for a file that does not parse or whose rewrite would not.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- d04e43c: fix(use-react): a built SSR server serves the files of its own build, wherever it is started from

  A server built with `stone build -r ssr` resolved its static files against `process.cwd()`, so the directory it was started from decided what it served:

  - Started from the project root (`node dist/server.mjs`, the command the documentation and a container's `CMD` usually give), `/assets/<bundle>.js` and the stylesheet answered 404. A server-rendered page arrived without its JavaScript and its CSS.
  - From the same directory, the server answered for the whole project: `/package.json`, the application sources under `/app/`, the server bundle at `/dist/server.mjs`, and any file left beside them.
  - Started from `dist/`, it worked, which is why nobody saw it.

  The generated server entry now sets `stone.http.files.rootDir` to the directory the entry itself lives in, which is the client output (`index.html`, `assets/`). The value is read from `import.meta.url` when the server starts, so it follows `dist/` when it is copied into an image or onto another machine, and no longer depends on where the process was launched. An application that sets `stone.http.files.rootDir` itself keeps what it set.

  When no `stone.http.files.rootDir` exists at all (a hand-written server entry without the `// %blueprint%` marker, or an application booted in-process by a test), the SSR static file middleware now serves nothing, where it used to serve the working directory. An application that relied on that must set `stone.http.files.rootDir`.

  An SSR application that was started from its project root, or that sits behind a process manager, should update: its assets are served again, and its sources no longer are.

  The new tests build a real SSR application with the workspace packages, start the built `server.mjs` as a real process from the project root, from `dist/`, from an unrelated directory and from a copy of `dist/` made elsewhere, and ask for the client bundle and for project files over HTTP. A second build sets `stone.http.files.rootDir` in the application and checks that it still wins.

- 96a6954: fix(use-react): the page a server-rendered build freezes into its server is data, not code

  `stone build` of a server-rendered application writes its `index.html` into `.stone/tmp/template.mjs`, which the built server imports to render every page. The document was pasted between two backticks, so it was a JavaScript template literal and not a string:

  - A backtick in the page (a code sample in a help text) or a backslash (a Windows path, a `\u` in prose) made `template.mjs` a syntax error. The build went through, and the server died at start with `SyntaxError: Unexpected identifier` or `Invalid Unicode escape sequence`.
  - A `${...}` in the page was evaluated by the server, without a word, and the page was served with the result: `total: ${1 + 1}` came out as `total: 2`. The document was executed as code.

  The document is now written as a string literal (`JSON.stringify`), so it comes out of the server exactly as it went in. A page with no backtick, no backslash and no `${` is unchanged byte for byte. A page that relied on `${...}` being evaluated in `index.html` gets the text as written: `index.html` is a document, and its placeholders are the HTML comments (`<!--app-html-->`, `<!--app-head-->`).

- bcd4046: fix(use-react): `stone dev` runs the whole application, and the built server serves what its pages need

  An application that stacks `@UseReact()` pages with a server adapter (`@NodeHttp()`) and a `@Controller` is one application with two contexts, and three things in the React plugin treated it as a page-only one.

  - `stone dev` started the client-only Vite server and nothing else. A controller route answered with the single page application's shell on `GET` and a 404 on `POST`, and the pages were not rendered on the server. It now boots the application for real: Vite loads the server entry the CLI generates (`.stone/server.dev.ts` or `.mjs`) in middleware mode, the Node HTTP adapter listens where the application says (`PORT`, `stone.adapter`), and Vite's client, `public/` files and hot module replacement sit in front of it. A change to a source file loads the server side again (one reload for a burst of changes), the old server is closed first so the port is never held twice, and an application that fails to start says why and waits for the next change. `--rendering csr`, or `csr` or `ssg` in the builder configuration, keeps the client-only server. An entry that does not end up listening over HTTP (another adapter) also falls back to it, with a warning. The development server of such an application now listens on the application's port, not on Vite's 5173.
  - The server built by `stone build` served the client assets from the working directory. Started from `dist/` it worked; started from the project root (a container's `WORKDIR`, `node dist/server.mjs`) it served none of the assets its pages link to, and served the project instead (`package.json`, the sources). It now serves the folder the bundle is in, wherever it is started from. `stone.http.files.rootDir` is still honored when the application sets it.
  - The entry stylesheet was linked unconditionally, as an absolute path on the disk of whoever ran the build. Vite rewrites it when `assets/css/index.css` exists and leaves it as written when it does not, so an application without that file shipped `<link href="/Users/.../index.css">` in `dist/index.html` and in the server's template. The link is now written only when the file exists, and the document the development server serves loads its script and its public environment file from the root, so they resolve at any path.

  The new tests build a mixed application with the real `stone` binary, read the built `index.html`, start the built server from the project root and request its assets and routes, and start a real `stone dev`, request a page and the controller, change the controller and request it again. Known limit, not changed here: the client and server outputs share `dist/`, so the server bundle is downloadable from the same folder it serves.

- 7bf6614: fix(cli): `stone list` and a mistyped command return when the application has no console adapter

  In an application that declares only an HTTP adapter (the official service starters, with or without any plugin installed), `stone list` never returned, and neither did `stone <anything it does not know>`. Both build the application and run `.stone/console.mjs`, an entry that asks for the console platform. When no declared adapter matches the platform asked for, the kernel keeps the application's only adapter (or its default one), so the entry started the application's HTTP server and waited on it for good. The React starters hang the same way, because their default adapter is the HTTP one.

  The console entry now checks which adapter was selected. When it is not the console adapter, it behaves as a console with no commands would: `--help` (what `stone list` runs) prints that the application has no console adapter and how to add one, and exits 0; any other command prints the same reason and exits 1. Nothing of the application is started. An application that does declare a console adapter is unchanged. The kernel's choice of adapter is untouched, so an application that relies on the default adapter keeps it everywhere else.

  The CLI's own entry (`consoleIndexFile`) and the React one (`reactConsoleEntryPointTemplate`) carry the same check. A project whose sources have not changed since the last run keeps the `.stone/console.mjs` generated by the previous version until `stone cache-clear` or the next change to its sources.

  The new tests run the entry as the CLI generates it, next to a real application with real adapters, with a deadline on the process: an HTTP-only application, a mistyped command, and an application with a console adapter and a command of its own (which must still list and run). The React entry is built by Vite, as `stone list` builds it, then run. Before the change the first two hung until the deadline (or crashed in the browser adapter, for the React fixture).

- c4a56a8: fix(cli): the scaffolder, the typings check, the Vite export, the browser bundle and the page contract do what they say

  Ten defects found by running the tools on real projects, each now covered by a test that runs the real thing.

  `pnpm dlx @stone-js/create` failed with `spawn stone ENOENT`: it started a `stone` binary looked up on the PATH, and a project that has not been installed has none. It now starts the CLI it depends on. `stone init` also writes the project name in `package.json` (a scoped name as typed, any other as the directory name made valid for npm) instead of leaving the id of the starter.

  `stone typings` failed under pnpm, which writes `.bin/tsc` as a shell script that Node cannot run. The compiler is now found as `typescript/bin/tsc`, in the project and else in the CLI, and a missing one says how to install it. `stone export vite` failed with ENOENT because the file it copies was never built; it is now shipped as `vite.config.js` in the package.

  `StoneClient`, `StonePage` and `StoneServer` were `undefined` at runtime in the built `@stone-js/use-react-core`, because its build skipped `.tsx` files. `react-dom/server` was loaded by every browser page: it is now imported where the server renders, and the default Vite config keeps it out of the `vendor` chunk. On the SPA lab app the code loaded at start drops from 566,711 to 360,711 bytes (172,391 to 109,277 gzipped). `getServerContent` is now asynchronous, which only matters to code that calls it directly.

  `stone build -r ssg` found the routes of the pages only when the views were lazy; it now reads them in both modes. `@Page('/path', { headers })` had no effect and is now applied to the response, before the handler runs, so a header the handler returns still wins. A handler that returns `{ data, total }` hands the page only `data`, which is the documented contract for `@PageStatus`, but nothing said so: in development a warning now names the keys that are left out. A function used as a head value was written with its source code: it is now left out, with a warning in development. The comment of `runServerLoader` said it never throws; on the client it does, and the comment now says so.

  `stone deploy --help` printed the help of the CLI, because yargs answered it before the command reached the application's own console: a task the program does not know is now handed to its wildcard command with its flags. A command declared without an alias answered any event that carried no task, ahead of the wildcard command, because `undefined === undefined`; an event with no task now matches nothing.

- fd3d5c0: fix(types): accept the options the documentation and the runtime already accept

  Behaviour does not change. Four types refused something the runtime has always accepted, so an application written the way the documentation shows failed to compile under `tsc` while working when run. Each is widened on the input side, the side an application writes. Nothing an application reads changes shape, and code that compiles today compiles unchanged.

  - **`defineConfig((blueprint) => blueprint.set(...))`** was rejected with TS2345 (`Type 'IBlueprint' is not assignable to type 'Promiseable<void>'`). The callback is called for its effect and what it returns is ignored, and `blueprint.set(...)` returns the blueprint, so the expression body is the shortest way to write it. `FunctionalConfiguration` now returns `Promiseable<unknown>`, which also covers `configure` and `afterConfigure` on a configuration class.
  - **`logger.level: 'info'`** was rejected with TS2322, because the level was typed by the `LogLevel` enumeration only, while the runtime reads the string and `defineLogger`'s own documentation writes `level: 'debug'`. `LoggerConfig.level` and the `level` option of `defineLogger` now take the enumeration or its string values (`'info' | 'warn' | 'error' | 'debug' | 'trace'`). The enumeration is unchanged and a string that is not a level is still refused.
  - **`defineStoneApp(options, [defineMiddleware(...)])`** was rejected, because the blueprints to merge were typed as full blueprints while `defineMiddleware`, `defineErrorHandler` and their siblings return partial ones. The parameter now takes partial blueprints, of which a full blueprint is a special case.
  - **`builder.watcher.debounce`** (`@stone-js/cli`) and **`useReact.viewTransitions`** and **`useReact.scrollRestoration`** (`@stone-js/use-react`) are read at run time and were missing from `BuilderConfig` and `UseReactConfig`. They are now typed, as a number of milliseconds (default `120`) and two booleans (default `true`). The two React options are declared by `@stone-js/use-react`, the renderer that reads them, as an addition to the `UseReactConfig` interface of `@stone-js/use-react-core`.

  The new tests compile small applications against the built declarations of each package, under `strict` and `exactOptionalPropertyTypes`, which is how a consumer sees them. Each of them fails under `tsc` on the previous sources, and each package now runs them with `test:types`, the way `@stone-js/authz` and `@stone-js/queue` do.

- 389ef14: fix(use-react): an error raised at the adapter is answered by what the request asked for, with its own status

  In an application that mixes `@UseReact()` with controllers, an error raised before the kernel is reached (a body that is not valid JSON, a body over the limit, an encoding the adapter cannot read, an error thrown by an adapter middleware) was answered by the adapter error handler `@UseReact()` registers, and it got two things wrong. It always rendered the HTML error page, so an API client sending `{bad` with `accept: application/json` got `500 text/html`. And it read the status from `error.statusCode` only, while the Node adapter puts the status of a body error on the cause (`error.cause.status`), so a 400 or a 413 became a 500. An application without `@UseReact()` answers 400 for the same request.

  The handler now decides the way the server's response hook does, with the same rule (one function, kept with the server code and not exported). A client that prefers JSON, or that states no preference and sends a JSON body or is an XMLHttpRequest, gets `{ "error": ... }`. A browser, a crawler and a bare `curl` still get the error page. A client error keeps its message ("Failed to parse the request body: ..."), and a server error never says more than "Internal Server Error", because a message can name a host or a table. The error is still logged, with its stack.

  The status is read where the platform adapters read it: `error.cause.status`, `error.cause.statusCode`, then `error.statusCode`, else 500. A number that is not an error status (200, 302, 1000) is no longer passed to the platform.

  Both error paths, this handler and the server's response hook, now add `Vary: Accept` to an error response whose representation depended on `Accept`, next to what the response already varies on, so a cache cannot hand one client's JSON to a browser asking for the same URL. A page that renders, a successful answer and an error answered without reading the request are left alone. When `Accept` states no preference the rule also reads `Content-Type` and `X-Requested-With`, and `Vary` lists `Accept` only.

  The new tests boot the fixture mixed application on a real `node:http` server and send raw requests (malformed body, oversized body, unsupported `Content-Encoding`, an adapter middleware that throws), then check status, `content-type`, `Vary` and body for each kind of client.

- 5b27e08: fix(use-react): a client that asks for JSON keeps the JSON of its errors

  In an application that mixes `@UseReact()` with controllers, every 4xx and 5xx response was replaced by the HTML error page, whatever the request asked for. A controller's 422 listing the invalid fields, a JSON 404 or a 500 the controller chose to report all reached an API client as an HTML document: the status survived, the explanation did not. The blog starter "isomorphic-validation" shows it as soon as `@UseReact()` and a page are added to it: `POST /tasks` with `{"title":5}` and `accept: application/json` answered `422 text/html` instead of the JSON its error handler built.

  The error page now replaces an error response only for a client that wants a page. Does the client want JSON? In order: an `Accept` header that prefers JSON to HTML says yes, one that prefers HTML says no, and when it states no preference (no header, or `*/*`) a request that sends a JSON body or is an XMLHttpRequest says yes. A browser navigation, a crawler and a bare `curl` state no JSON preference and still get the HTML error page, as before.

  For a client that wants JSON:

  - The body a controller or an error handler produced is left as it is: the 422 of a validation error handler, a JSON 404, a 500 the controller reported.
  - An error that nothing handled used to become the HTML page. It becomes `{ "error": "Internal Server Error" }` with the status the error handler chose. A client error that declares its own message keeps it (`409`, "That title is already taken."), and a server error never says more than "Internal Server Error", because a message can name a host or a table. The error is still logged, with its stack.
  - A failing `@Page` route is answered the same way. Nothing about the route makes HTML the better answer for a client that asked for JSON, and nothing in the browser or the hydration code sends such a request. A page that renders still answers HTML, since a page has no other representation.

  Errors raised at the adapter, before the kernel runs (a body that is not valid JSON, for example), are answered the same way by the change that follows this one.

  The new tests boot a real mixed application with `createTestApp()` (the starter's controller, `@Validation()` and `ValidationError` handler, plus `@UseReact()` and two pages) and check status, `content-type` and body for a JSON client, a browser, a client with no preference and an XMLHttpRequest. To run them, this package now has `@stone-js/testing`, `@stone-js/validation`, `@stone-js/node-http-adapter` and `zod` as development dependencies, and its type check and test runner use the same decorator settings as a starter.

- 1ec9c30: feat(use-react): `@stone-js/use-react/testing` mounts a view under the real Stone context

  Testing one component meant building the context by hand: a fake container that answers `make` and `has`, a fake router, a fake event. Each application wrote that harness for itself, and each copy drifted from what a page really receives. The repository's own `StoneLink` test was one of them.

  `renderPage(element, options)` replaces it. It boots the application in memory with `createTestApp`, dispatches `url` through it, then mounts the element inside the tree a page gets in production: the real container, a real router with the application's routes, a real `IncomingBrowserEvent`, and the registered view providers. `useContainer()`, `useRouter()`, `useRoute()`, `useEvent()`, `useData()`, `useService()` and `StoneLink` behave as they do in the application. It resolves with what Testing Library's `render` returns, and ships no assertion, matcher or snapshot format.

  ```tsx
  await renderPage(<Note />, {
    url: "/notes/1",
    data: { title: "Hello" },
    bindings: { clock },
  });
  ```

  It is a separate entry because an application bundle has no business carrying it. `@stone-js/testing` and `@testing-library/react` are optional peer dependencies of `@stone-js/use-react`, needed only by whoever imports `@stone-js/use-react/testing`. Dispatching `url` also runs that route's own loader, with your `bindings`, and a page declared without a `name` cannot be linked to by name: the README says both.

  Nothing changes for an application that does not import the new entry.

- Updated dependencies [2d1e521]
- Updated dependencies [57a2979]
- Updated dependencies [0bd2ce5]
- Updated dependencies [a522a97]
- Updated dependencies [9f8ed31]
- Updated dependencies [7f4a492]
- Updated dependencies [5e2fa3a]
- Updated dependencies [f002aaf]
- Updated dependencies [e57d8bb]
- Updated dependencies [c4a56a8]
- Updated dependencies [b11fac0]
- Updated dependencies [b11fac0]
  - @stone-js/filesystem@0.8.21
  - @stone-js/pipeline@0.8.21
  - @stone-js/use-react-core@0.8.21
  - @stone-js/use-view@0.8.21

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

- 51fa353: fix(use-react): the generated entry takes modules, not everything under `app/`

  The client, server and dev entries globbed `app/**/*.**` and eagerly imported the result. That takes images, stylesheets and JSON, and **i18n catalogues above all**: they live at the conventional `app/i18n`, they are meant to load one locale at a time, and a static import always wins over a dynamic one. So an application with lazy i18n shipped every catalogue of every locale in its entry chunk, and the only sign was a wall of Rollup warnings inside a build log.

  Reported by a pilot with 68 catalogues in two languages, whose entry chunk carried 860 KB of translations a given reader would never read.

  **Reproduced without any i18n at all**, which is what says where the defect is: two JSON files under `app/i18n` in the published React starter, and both strings land in the entry chunk. Nothing imported them.

  The entries now glob modules: `app/**/*.{ts,tsx,js,jsx,mjs}` when pages are bundled with everything else, `app/**/*.{ts,js,mjs}` when they come through their own module. Written once, used at the five places that generate an entry, so they cannot drift apart again. An entry spreads each module's exports into `stoneApp({ modules })`, so a data file swept in was not only weight in the chunk, it was junk in the module list.

  `stone.builder.input.all` and `stone.builder.input.app` still override, as before. One correction to the report: **they are read.** Measured on the starter, setting `input.all` does move the catalogues out of the entry. An application seeing no effect from it is almost certainly carrying its own exported `client.ts` whose glob is written out literally instead of `%pattern%`: the generator replaces the placeholder, and a file without one keeps whatever it was exported with, forever.

- 00f45f8: fix(use-react-native): the root component works, and the published subpaths carry their types

  Two defects in the renderer's public surface, both found by a pilot running the framework on a
  device, and both invisible from inside this repository.

  **`StoneNativeApp` could not be mounted where the documentation says to mount it.** It reads the
  screen stack through the service container, and the container is scoped to an event.
  `registerRootComponent` mounts the root before any event exists and outside every one that follows,
  so there is no container there: the first render threw `useStone(): no Stone context found` and the
  application red-screened at boot. Every starter mounts it exactly that way.

  Nothing caught it because every test in this package supplied a context, and `expo export` proves a
  bundle, never a boot. A component that cannot work without a context passed its suite by always
  being given one.

  The stack is now published where the build phase decides it, so a component outside every event can
  reach the same object. This is not a second source of truth: a navigation stack spans events by
  nature and was already a singleton on the blueprint. Inside a screen the container still wins,
  because inside an event it is authoritative. The new tests mount the root with no context above it,
  which is the case that ships.

  **Four published subpaths declared a `types` file that does not exist**: `@stone-js/use-react/cli`,
  and `use-react-native`'s `cli`, `metro` and `navigation`. A single-entry build whose source sits in
  a folder emits a folder, so `src/navigation/index.ts` becomes `dist/navigation/index.d.ts` and never
  `dist/navigation.d.ts`. The code resolved, so nothing failed; only the types were missing, and
  `StoneNativeStack`, the navigator the documentation recommends, imported as `any` with untyped
  options.

  A new `check:exports` runs in CI and fails when an `exports` target points at a file that is not
  there. It was verified by putting the broken path back and watching it refuse.

- 4b115a9: fix(use-react): `stone dev` starts again for a React application

  The generated dev-server entry imported `runDevServer` from `@stone-js/cli`. Both runners moved into this package when it took over the React build, and the template kept naming the package it had left, so every `stone dev` of a React application died before a single line of the application ran:

  ```
  import { runDevServer } from '@stone-js/cli'
  SyntaxError: The requested module '@stone-js/cli' does not provide an export named 'runDevServer'
  ```

  Reproduced on the published starter, and it has been broken since the build moved, not since the last release. Nothing caught it because no test starts a dev server, and the generated file is only ever executed by one. The two tests that covered this template asserted the import **as a string**, which is why they stayed green through the move; they now check the specifier and the name against the module itself, so renaming or moving a runner fails in the suite instead of at the first `stone dev` somebody runs.

- 4b115a9: chore(security): eight advisories published since the last release

  The lockfile audit refused, on both lockfiles, without a single dependency having changed here: the advisories are new, which is the whole reason that gate follows the lockfiles rather than a list somebody maintains.

  `browserslist` is the one that mattered, because it is a **direct** dependency of `@stone-js/use-react` and its two advisories are rated high (unbounded memory growth, and a crash through a prototype write). The declared range already allowed the patch, so refreshing was enough.

  The rest are transitive and pinned through `pnpm.overrides`, each in the lockfile that owns it, since a nested lockfile does not inherit the root's: `fast-uri` moved from `>=4.1.2` to `>=4.1.3` (three high advisories), `qs` to `>=6.16.0`, and `@xmldom/xmldom` to `>=0.8.15` and `>=0.9.12` in the monorepo starter, where two branches of it coexist under Expo and each needed its own pin.

  Nothing in the framework's own code changes.

- c142c6e: fix(use-react): a server-rendered page carries the public environment script

  An SSR document served `<!--env-js-->` verbatim to every visitor, while the built `index.html` sitting next to it carried `<script src="/env/environments.js">`. So `window.process.env` was empty on a page rendered by the server and populated on the same page rendered by the client, and nothing said so.

  Reported by a pilot as reproducible. It is, and the build pipeline says why without needing a build:

  ```
  6  GenerateReactServerFileMiddleware   reads dist/.stone/tmp/index.html and freezes it into the server bundle
  7  BuildReactServerAppMiddleware       bundles the server, marker and all
  8  BuildReactCleaningMiddleware        moves that same file to dist/index.html
  9  GeneratePublicEnvFileMiddleware     replaces the marker in dist/index.html
  ```

  The template is captured at step 6 and the marker is replaced at step 9, on a file the server never reads again. The client got the script; the server kept the comment, for the life of the build.

  The injection now happens where the template is captured, before it is frozen into the bundle. And it is one function used by the three places that do it, because three hand-written copies of one replacement is how one of them stayed wrong through a release.

  The end-to-end run on a real SSR application with a `.env.public` is the one check I could not perform here; the pipeline order and a unit test are what this rests on.

- 4b115a9: feat(use-react): a link addressed by route name, and the hook behind it

  ```tsx
  <StoneLink name='notes.show' params={{ id: note.id }}>Read it</StoneLink>
  <StoneLink name='notes.index' query={{ page: 2 }} hash='top'>Page 2</StoneLink>
  ```

  `StoneLink` took a path, as `href` or `to`. Writing a path in a component makes the component own something the router owns: the day the path changes, every link that spelled it out is wrong, and nothing says so. A link that names a route cannot go stale, and a name nobody declared says so in the console instead of rendering a broken address that looks fine.

  Everything `router.generate()` accepts is a prop: `params`, `query`, `hash`, `protocol` and `withDomain`. The generation is the router's own, so a link and a redirect built from the same name cannot disagree.

  **The resolution lives in `@stone-js/use-react-core`, as `useLink`.** An anchor is a browser element and a route name is not: a React Native application has no `<a>` and needs exactly what the hook returns, so only the rendering belongs to this package.

  ```ts
  const { href, isCurrent, navigate } = useLink({
    name: "notes.show",
    params: { id },
  });
  ```

  **A parameterised link is highlighted correctly for the first time.** The selected class compared the generated `/notes/42` against the current route's pattern `/notes/:id`, which are never equal, so a link to any route with a parameter was never marked current. A named link is compared by name and by the parameters it named; one that names no parameter is current for every value of them, which is what a navigation highlight wants. A raw address is still compared against the current path.

  `href` and `to` keep working, with `to` still accepting either a path or `NavigateOptions`: nothing to change in an existing application. `name` is the one to write now, and the props are a union, so the compiler asks for one of the three instead of letting a link render with nothing to point at.

  One more thing the tests caught: the failure path resolves the bound logger, or falls back to `console`, and never the static `Logger`, which throws when it has not been initialised. Warning about a broken link must not break the page.

- Updated dependencies [998a38c]
- Updated dependencies [e3eaa2d]
- Updated dependencies [4b115a9]
  - @stone-js/cli@0.8.20
  - @stone-js/filesystem@0.8.20
  - @stone-js/use-react-core@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/pipeline@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/browser-core@0.8.20
  - @stone-js/browser-adapter@0.8.20
  - @stone-js/node-cli-adapter@0.8.20
  - @stone-js/use-view@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
- Updated dependencies [859d6ed]
- Updated dependencies [de9865b]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/pipeline@0.8.19
  - @stone-js/cli@0.8.19
  - @stone-js/browser-adapter@0.8.19
  - @stone-js/browser-core@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/node-cli-adapter@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/use-react-core@0.8.19
  - @stone-js/use-view@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/use-react-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/pipeline@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/filesystem@0.8.18
  - @stone-js/router@0.8.18
  - @stone-js/browser-core@0.8.18
  - @stone-js/browser-adapter@0.8.18
  - @stone-js/node-cli-adapter@0.8.18
  - @stone-js/use-view@0.8.18
  - @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/browser-adapter@0.8.17
  - @stone-js/browser-core@0.8.17
  - @stone-js/cli@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/node-cli-adapter@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/use-react-core@0.8.17
  - @stone-js/use-view@0.8.17
  - @stone-js/pipeline@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [2c11b54]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/http-core@0.8.16
  - @stone-js/cli@0.8.16
  - @stone-js/use-react-core@0.8.16
  - @stone-js/use-view@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/pipeline@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/filesystem@0.8.16
  - @stone-js/browser-core@0.8.16
  - @stone-js/browser-adapter@0.8.16
  - @stone-js/node-cli-adapter@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/pipeline@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/http-core@0.8.15
- @stone-js/router@0.8.15
- @stone-js/browser-core@0.8.15
- @stone-js/browser-adapter@0.8.15
- @stone-js/node-cli-adapter@0.8.15
- @stone-js/use-view@0.8.15
- @stone-js/use-react-core@0.8.15
- @stone-js/cli@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
- Updated dependencies [13915d4]
- Updated dependencies [311d395]
  - @stone-js/router@0.8.14
  - @stone-js/node-cli-adapter@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/http-core@0.8.14
  - @stone-js/browser-core@0.8.14
  - @stone-js/use-react-core@0.8.14
  - @stone-js/cli@0.8.14
  - @stone-js/use-view@0.8.14
  - @stone-js/browser-adapter@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/pipeline@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- Updated dependencies [8c2b600]
  - @stone-js/http-core@0.8.13
  - @stone-js/use-react-core@0.8.13
  - @stone-js/core@0.8.13
  - @stone-js/pipeline@0.8.13
  - @stone-js/config@0.8.13
  - @stone-js/filesystem@0.8.13
  - @stone-js/router@0.8.13
  - @stone-js/browser-core@0.8.13
  - @stone-js/browser-adapter@0.8.13
  - @stone-js/node-cli-adapter@0.8.13
  - @stone-js/use-view@0.8.13
  - @stone-js/cli@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [03bf130]
- Updated dependencies [047d9b0]
- Updated dependencies [c971168]
- Updated dependencies [c971168]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12
  - @stone-js/http-core@0.8.12
  - @stone-js/use-react-core@0.8.12
  - @stone-js/use-view@0.8.12
  - @stone-js/core@0.8.12
  - @stone-js/browser-adapter@0.8.12
  - @stone-js/browser-core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/node-cli-adapter@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/pipeline@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- b568e53: refactor(use-react): the React renderer now carries its own build

  The CLI knew how to build a React application. It shipped Vite, `@vitejs/plugin-react`,
  `vite-plugin-babel` and `browserslist` to prove it, and a project that renders nothing on a screen
  installed all four. That was backwards: the tool that runs commands does not get to know what a
  view is, and the one qualified to answer how React views become an application is the React
  renderer.

  So the answer moved to where it belongs. `@stone-js/use-react` now owns the React build end to end
  (CSR, SSR, SSG, the dev server, the preview server, the console build and the SSG prerender) and
  declares it as a CLI plugin, auto-discovered from `stone.cliPlugin`. Installing the renderer is
  still all a React project does; the CLI simply no longer pretends to know why.

  **The CLI keeps one target, `server`, and its dependency on the renderer is gone.** It was a real
  dependency, in a package a backend-only project installs, and removing it also removed the last
  cycle in the workspace: `@stone-js/cli` and `@stone-js/use-react` used to depend on each other, so
  the order they built in was whatever pnpm decided that day. The renderer builds after the CLI now,
  which is the only order that ever made sense.

  **Nothing changes for an application.** `stone dev`, `stone build`, `stone preview`, `stone serve`
  and `stone build react` behave as before, because the target is registered the same way the native
  one is: a config-phase middleware, additive, so a project that declared its own targets keeps them.
  This was verified rather than assumed. The three rendering modes were built from the same sources
  before and after the move, in both the declarative and the imperative style, and produced the same
  set of output files, with the SSG prerender still carrying its rendered markup. The one difference
  in the bundles is that a blueprint an application does not reach is now tree-shaken out of it.

  **Only a project importing the CLI's React internals has anything to do**, and only if it reached
  past the public commands: `ReactBuilder`, the build middleware, `viteConfig`, the entry-point
  templates and the SSG helpers are now imported from `@stone-js/use-react/cli` instead of
  `@stone-js/cli`. The CLI's own helpers they build on (`isCSR`, `isSSR`, `isSSG`, `isTypescriptApp`,
  `generatePublicEnvironmentsFile`, `getStoneBuilderConfig` and the rest) stay where they are.

  **One behaviour did change, and for the better: the SSG prerender now runs its SSR server on the
  Node that is building.** It spawned `node`, a bare command name resolved through `PATH`, which
  decides neither that the interpreter is the one that just produced the bundle nor that the directory
  it came from is trustworthy. `process.execPath` answers both. The two SSG lab applications still
  pre-render their routes with their markup intact, which is how a wrong interpreter would have shown
  itself.

  This is the same move the native target already made, applied to the platform that came first. A
  module owns its build, the CLI owns none of them, and adding a renderer to the ecosystem no longer
  means editing the CLI.

- Updated dependencies [b2ff332]
- Updated dependencies [13cebd1]
- Updated dependencies [b568e53]
  - @stone-js/cli@0.8.11
  - @stone-js/http-core@0.8.11
  - @stone-js/core@0.8.11
  - @stone-js/use-react-core@0.8.11
  - @stone-js/browser-adapter@0.8.11
  - @stone-js/browser-core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/node-cli-adapter@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/use-view@0.8.11
  - @stone-js/pipeline@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- 18644c8: feat(router): navigation becomes an effect the platform provides, not an assumption

  `Router.navigate()` was the one place the universal router stopped being universal: it reached
  straight for `window.history` and `window.dispatchEvent`, and threw outside a browser. Everything
  around it, matching and generating a path from a route name, is platform-independent already.

  Only that last step is now delegated, to a `RouterNavigator` under `stone.router.navigator`:

  ```ts
  export type RouterNavigator = (context: NavigationContext) => void;
  // NavigationContext: { path, replace, options }
  ```

  The router still does the platform-independent work before calling it, so a navigator receives a
  resolved path and performs one effect. `browserNavigator` is the fallback when none is configured,
  and it is the exact behaviour that was inlined before (push or replace a History entry, then
  announce it so the adapter re-enters the kernel), which means **nothing changes for a web
  application**: a `navigate()` outside a browser still throws the same `RouterError`.

  The fallback lives in `Router.navigate()` and deliberately **not** in the router's blueprint. Pinning
  it there would make "not configured" indistinguishable from "configured to be the browser", and an
  adapter for another platform could never tell whether it was free to install its own: it could not,
  and `navigate()` on a phone threw "browser environment" instead of navigating.

  One ordering nuance for the curious: with a route name and no browser, the missing-route error now
  surfaces before the missing-browser one, because resolving the path no longer waits behind a
  platform check.

  **`ViewEngine` no longer requires a DOM element to mount into.** `mount` and `hydrate` were typed
  `(node, container: Element)`, a DOM type in the middle of the engine-agnostic contract. The host is
  now a third type parameter defaulting to `Element`, so every existing engine and call site is
  unchanged, and an engine on a platform with no element tree (React Native registers a root
  component) can name its own host.

  **`ReactViewEngine` no longer instantiates a `TextEncoder` at import time.** It moved inside the
  streaming helper that uses it. Importing a module should not require a global that only server
  streaming needs, and some client engines do not have it.

  Together these are what a platform outside the browser needs from the shared layers, and they are
  the reason the React Native work needs no fork of the router or of the view contract.

- 318cbf5: refactor(use-react): the platform-independent half becomes `@stone-js/use-react-core`

  Both React renderers, the web one and the native one, do the same work before they differ.
  Resolving which component answers a route, loading a lazy page, running its loader, wrapping
  it in its layout, merging the head, running the view hooks: none of that is web or native.
  It now lives in `@stone-js/use-react-core`, and `@stone-js/use-react` depends on it and
  re-exports it.

  **Nothing changes for you.** Every symbol you imported from `@stone-js/use-react` still
  comes from `@stone-js/use-react`: its public surface was measured before and after the split
  and is identical, 176 exports either way. No import in an application, a starter or the CLI
  moves.

  **Why a package and not a folder.** A React Native bundler resolves every import it sees,
  including dynamic ones, so a module that reaches for `react-dom` cannot be loaded on a phone
  at all, whatever its code paths do at runtime. `@stone-js/use-react`'s published entry also
  pulls the SSR bundle, and with it `node:http`. The split is what makes one domain reachable
  from both platforms; the emitted `dist/index.js` of the new package is checked to import
  nothing but `@stone-js/core`, `@stone-js/router`, `@stone-js/use-view` and `react`.

  What stayed in `@stone-js/use-react`: mounting a root and hydrating server markup, the HTML
  shell, the snapshot script tag, the `ReactViewEngine`, `StoneLink`, `StoneOutlet`,
  `StoneError`, the DOM helpers, the server and browser sub-trees, and the two hooks that need
  the web runtime (`useRuntime`, `useHead`). What moved: the page, layout and error-page
  contracts and their decorators, the React context, the eleven platform-independent hooks,
  view providers, the blueprint middleware that reads decorator metadata, and the render
  orchestration.

  One behaviour change, and it is the seam that made the split possible:
  `buildAdapterErrorComponent` no longer imports the `StoneError` component. It takes an
  optional `fallback` component instead, and `@stone-js/use-react` passes `StoneError` as it
  always did. Called without a fallback it now returns `undefined` rather than rendering an
  `<h1>`, because a package that may be rendering native views cannot reach for HTML.

  `ReactViewEngine` gained the tests it was missing (mount update, hydration, stream
  cancellation, a failing shell), which took `@stone-js/use-react` from 96.55% to 100% function
  coverage on the way through.

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
- Updated dependencies [318cbf5]
  - @stone-js/router@0.8.10
  - @stone-js/use-view@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/use-react-core@0.8.10
  - @stone-js/browser-adapter@0.8.10
  - @stone-js/browser-core@0.8.10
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

- 2ed390b: A test keeps the application's platform, so every context is testable in memory.

  The harness introduced a `test` platform of its own, and that quietly broke fidelity: adapters
  contribute much of what an application is through **platform-conditional** blueprint middleware
  (`if (blueprint.get('stone.adapter.platform') === NODE_HTTP_PLATFORM) …` sets the HTTP response
  type). Under a platform nobody declared, every one of those conditions was false and the kernel built
  a bare `OutgoingResponse`. A JSON API survived, because passing content through is all it needs; a
  rendered page did not, because the view layer calls `response.isError()`.

  A test is now the same context minus the network: the platform, the response type and the error
  handlers are the application's own, and only the integration is replaced. Adapter middleware is
  dropped, since it exists to normalise a raw platform event and a test supplies a ready
  `IncomingEvent`.

  `createTestApp({ platform })` names the context when an application stacks several — the HTTP context
  of an app that is also a CLI, or the browser context of a pure SPA, where neither adapter claims the
  default and nothing was selected at all. It uses the core's own selection rule rather than a
  mechanism of its own.

  `@stone-js/use-react` renders into a minimal HTML shell when no template is configured, warning once,
  instead of refusing to render. A build always generates one; reaching the fallback means either a test
  (where it is the point) or a build that did not run, and an unstyled page with a warning beats a page
  that cannot render. The shell carries what the renderer splices into, `<title>` included, because a
  page's title is replaced in place rather than inserted.

  Verified through `stone test` on four real applications: a REST API, SSR, SSG and a SPA.

- Updated dependencies [97a6730]
- Updated dependencies [0629318]
- Updated dependencies [5e01789]
- Updated dependencies [be13033]
- Updated dependencies [8b2bd5d]
- Updated dependencies [6584764]
- Updated dependencies [b3efe5f]
- Updated dependencies [caf14e3]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e507985]
- Updated dependencies [2ed390b]
  - @stone-js/http-core@0.8.9
  - @stone-js/browser-adapter@0.8.9
  - @stone-js/browser-core@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/router@0.8.9
  - @stone-js/use-view@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/config@0.8.8
- @stone-js/http-core@0.8.8
- @stone-js/router@0.8.8
- @stone-js/browser-core@0.8.8
- @stone-js/browser-adapter@0.8.8
- @stone-js/use-view@0.8.8

## 0.8.7

### Patch Changes

- @stone-js/core@0.8.7
- @stone-js/config@0.8.7
- @stone-js/http-core@0.8.7
- @stone-js/router@0.8.7
- @stone-js/browser-core@0.8.7
- @stone-js/browser-adapter@0.8.7
- @stone-js/use-view@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/config@0.8.6
- @stone-js/http-core@0.8.6
- @stone-js/router@0.8.6
- @stone-js/browser-core@0.8.6
- @stone-js/browser-adapter@0.8.6
- @stone-js/use-view@0.8.6

## 0.8.5

### Patch Changes

- @stone-js/core@0.8.5
- @stone-js/config@0.8.5
- @stone-js/http-core@0.8.5
- @stone-js/router@0.8.5
- @stone-js/browser-core@0.8.5
- @stone-js/browser-adapter@0.8.5
- @stone-js/use-view@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/config@0.8.4
- @stone-js/http-core@0.8.4
- @stone-js/router@0.8.4
- @stone-js/browser-core@0.8.4
- @stone-js/browser-adapter@0.8.4
- @stone-js/use-view@0.8.4

## 0.8.3

### Patch Changes

- @stone-js/core@0.8.3
- @stone-js/config@0.8.3
- @stone-js/http-core@0.8.3
- @stone-js/router@0.8.3
- @stone-js/browser-core@0.8.3
- @stone-js/browser-adapter@0.8.3
- @stone-js/use-view@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/browser-adapter@0.8.2
  - @stone-js/browser-core@0.8.2
  - @stone-js/http-core@0.8.2
  - @stone-js/router@0.8.2
  - @stone-js/use-view@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/browser-adapter@0.8.1
  - @stone-js/browser-core@0.8.1
  - @stone-js/http-core@0.8.1
  - @stone-js/router@0.8.1
  - @stone-js/use-view@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js Use React" extension will be documented in this file.

## Unreleased

## [0.3.1](https://github.com/stone-foundation/stone-js-use-react/compare/v0.3.0...v0.3.1) (2026-06-13)

### Miscellaneous Chores

- update Stone core dep ([#20](https://github.com/stone-foundation/stone-js-use-react/issues/20)) ([3191345](https://github.com/stone-foundation/stone-js-use-react/commit/319134518a471690f95933069a79f8952618b6e3))

## [0.3.0](https://github.com/stone-foundation/stone-js-use-react/compare/v0.2.0...v0.3.0) (2026-03-29)

### Features

- improve StoneLink, StoneOutlet and Page ([#17](https://github.com/stone-foundation/stone-js-use-react/issues/17)) ([738ee77](https://github.com/stone-foundation/stone-js-use-react/commit/738ee7736347a79ab88cc9161d7660849d659203))

## [0.2.0](https://github.com/stone-foundation/stone-js-use-react/compare/v0.1.0...v0.2.0) (2025-06-16)

### Features

- split backend and frontend modules for frontend compatibility ([#6](https://github.com/stone-foundation/stone-js-use-react/issues/6)) ([cea717d](https://github.com/stone-foundation/stone-js-use-react/commit/cea717df59d931171c9b983d21c54ed07570bf46))

## 0.1.0 (2025-06-13)

### Features

- initial release with full SSR/SPA React integration ([#1](https://github.com/stone-foundation/stone-js-use-react/issues/1)) ([24ac478](https://github.com/stone-foundation/stone-js-use-react/commit/24ac47827834abe5b56b9c1fd2db34239644d86b))

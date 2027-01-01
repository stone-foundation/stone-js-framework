# Changelog

## 0.9.0

This release freezes the public API. Until 1.0.0, only bug fixes, security fixes and documentation fixes are published. See [STABILITY.md](https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md) and [MIGRATION-0.9.md](https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md).

### Patch Changes

- fix(cli): `stone init` no longer reports a failure for a project it created

  The last step runs `git init`, `git add` and the first commit. On a machine where git has no identity to sign with (a new laptop, a container, a CI runner), that commit is refused, and the command ended with status 1 after the whole project was on disk. The project is now kept, the command ends with 0, and a warning says why the first commit is missing and how to make it.

- b42d056: fix(cli): `stone build` evaluates a lazily imported package before the application boots

  The server artefact is one file, so a lazy `import('ws')` is inlined. Rollup places the inlined code after the entry, and the generated `server.mjs` awaits the application at the top level (`await stoneApp(...).run()`). An adapter or a driver that loads its package while the application boots (`ws` for `@stone-js/node-ws-adapter`, `ioredis` for the Redis drivers) therefore imported a module that had not been evaluated yet, and the application died with `TypeError: WebSocketServer is not a constructor` or `IORedis is not a constructor`. The only way out was to list the package in `rollup.bundle.external`.

  A literal `import('package')` that the bundle contains now also makes that package a static dependency of the module that wrote it, so it is evaluated first. Nothing runs earlier than before in practice, since the inlined code always ran at startup, just too late. A package left external (listed in `external`, an optional peer the project did not install, a Node built-in), a relative import and a computed specifier are untouched.

  The `external: ['ws', 'ioredis']` workaround is no longer needed. A project that keeps it still works.

  The new tests bundle a real fixture with the CLI's own bundle configuration (a CommonJS package with an ESM facade, loaded lazily by a package that is marked side-effect free, as `ws` and the `@stone-js/*` packages are) and run the result with Node. Built the same way, an application that boots a `ws` server now completes a WebSocket handshake. The bundle of an application that has no lazy package is byte-identical to the one it had before.

- 435e526: fix(cli): the create questionnaire offers every module a new application can opt into

  **Five published modules could not be picked in `npx @stone-js/create`.** The questionnaire lists
  the modules by hand, and `@stone-js/config-source`, `@stone-js/filesystem`, `@stone-js/rate-limit`,
  `@stone-js/notifications` and `@stone-js/mcp` had never been added to it. An application that
  wanted one had to install it after the scaffold, with nothing in the prompt to say it existed.

  They are offered now, each next to the modules it belongs with: config sources and the filesystem
  with the core modules, rate limiting with authorization, MCP with OpenAPI, and notifications with
  the other infrastructure modules.

  What stays out is deliberate, and now written down and tested. `@stone-js/testing` and
  `@stone-js/mcp-dev` are development tools, every starter already carries the first as a
  development dependency, and a module picked here is installed as a runtime dependency. Starter
  packs, the CLI, and the building blocks that come with a module or an adapter (`core`, `config`,
  `pipeline`, `service-container`, `http-core`, `browser-core`, `use-react-core`) are not offered
  either. A new test compares the questionnaire with the packages the workspace publishes, so a
  module that ships without being offered, or excused, fails the suite instead of going unnoticed.

- 6e7d350: fix(cli): the build detects what a project declares, not which words its files contain

  When `stone.config` and the command line say nothing, `stone build` reads the files under `app/` to decide how to build: declarative or imperative (`isDeclarative`), lazy views (`isLazyViews`) and client-side or server-side rendering (`isCSR`, `isSSR`, `inferRenderingStrategy`). Each of those was a text test, `content.includes('@StoneApp')` and the like, so a file that merely _mentioned_ a name decided for the whole project. A documentation page whose JSX shows `@StoneApp()` in a code sample, a comment that cites `@Routing`, a string or a template literal that spells `import ... from '@stone-js/browser-adapter'`: every one of them carries the words and declares nothing, and each could flip the detection. The worst of them, because client-side rendering is tested first: one page that quoted a single browser adapter import made a server-rendered application build as a single page application.

  The three checks now read the file's syntax tree, as `declaresAppLevelDecorator` already does for the lazy pages check:

  - **Declarative**: a class carries `@StoneApp`, and the file imports `@stone-js/core`.
  - **Lazy views**: the file imports `@stone-js/router` and either a class carries `@Routing` or `routerBlueprint` is used as code.
  - **Rendering**: the strategy comes from the modules the file imports. The browser adapter alone is client-side, next to another adapter it is server-side. Imports count in every form: `import`, `export ... from`, `import x = require('x')`, `import('x')`, `require('x')` and the `import('x')` of a type.

  The same words in a string, a template, a comment, a JSX attribute or JSX text are never a declaration. An imperative project (`defineStoneApp(...)`, `routerBlueprint`, `browserAdapterBlueprint`) is recognised as before.

  What an existing project can notice, and only when its `app/` folder holds a file that mentions these names without declaring them (a documentation page, a sample): that file no longer makes the project declarative, no longer turns lazy views on (the default configuration already turns them on, so that check only decides when `lazy` is left unset), and no longer makes it read as client-side or server-side rendered. The documentation site is the example: before its restructuring it read as both client-side and server-side rendered because of its pages, and it is now only server-side rendered, which is what it is.

  Checked against everything this repository holds: 2,034 `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` and `.mjsx` files, among them 38 application folders (the starters, the lab applications, the blog starters, the monorepo apps, the testing fixture and the documentation site). The 37 application entry files of the starters, the lab, the blog starters and the site keep the verdicts they had, and 37 of the 38 projects get the same four answers (lazy views, declarative, client-side, server-side). The 95 files whose verdict moves are all files that mention the names without declaring them (documentation pages, the JSDoc of decorators, strings in tests), and an independent reading, the old text rules applied to the output of `maskNonCode`, agrees with the new one on all 2,034. Two small things also change for real code: `@ StoneApp()` with a space after the arobase is now recognised, and a decorator on a method or a field is no longer taken for the application's declaration.

  A file that does not parse keeps the text test it was always judged by. Files are parsed only when they contain the words in question, and a parsed file is remembered until its text changes, so detection costs close to what the text test did, even on a documentation site whose pages all mention these names.

  `inferRenderingStrategy(content, fileName?)` takes an optional second argument, the file name, so a `.ts`, `.tsx` or `.jsx` file is parsed as what it is (default: TSX). `readSourceDeclarations(source, fileName)` and the `SourceDeclarations` type are new exports: they list the modules a file imports, the decorators of its classes and the identifiers it uses.

- 4431dd7: fix(cli): a command run with `--json` prints no banner

  Every command starts by printing the Stone.js logo on stdout, which put it in front of the document of any command that is meant to be read by a program. `PrintBannerHook` now skips it when the command was given `--json`. Without the flag nothing changes.

- b918c53: chore(cli): remove the `startersRepo` create option, which nothing ever read

  `CreateAppConfig` declared a `startersRepo` option, defaulting to the starters git repository, and
  `stone.createApp.startersRepo` looked like the way to point the scaffolder at a repository of your
  own. It was not: nothing in the CLI read it. Starters are resolved from the `@stone-js/starters`
  package by default, or from the links given with `--starters` (or `stone.createApp.starters`), and
  setting `startersRepo` changed none of that. A setting that silently does nothing is worse than no
  setting, so the field is gone from the `CreateAppConfig` type and from the defaults.

  Nothing changes at run time, since the value was never used. If you set `startersRepo` somewhere,
  delete it and pass the repository as a link instead, for example `--starters github:owner/repo`. If
  your own TypeScript code reads or writes `CreateAppConfig['startersRepo']`, it stops compiling
  until you drop that line.

- b3675c0: fix(testing): decorated classes work under plain vitest and `stone test` on Vite 6, 7 and 8

  A test runner transpiles instead of building, so it has to be told to emit TC39 decorators (the form Stone.js reads through `Symbol.metadata`). Until now that was an `esbuild` option, which Vite 6 and 7 honour. Vite 8 replaced esbuild with Oxc, which ignores that option and cannot emit this form at all, so every decorated class failed with the "legacy decorator" error, under `stone test` and under plain `vitest` alike.

  - `@stone-js/testing/vitest` now exports `decoratorsPlugin()`, a Vite plugin that lowers the decorators of TypeScript files with esbuild before the bundler sees them. It is the same transformer and the same semantics Vite 6 and 7 used, so it works on every Vite version. `decoratorSemantics` stays for a project that is on Vite 6 or 7 and prefers the option. `@stone-js/testing` now depends on `esbuild`.
  - `stone test` uses the plugin when the project has a version of `@stone-js/testing` that publishes it, and falls back to the `esbuild` option otherwise.
  - The error a legacy-form decorator throws no longer tells you to run the suite with `stone test` (which is what had just failed). It names the cause and the two fixes: `decoratorsPlugin()` on any Vite, or the `esbuild` option on Vite 6 and 7. The class, method and field forms now share one message instead of two stale copies.

  A project on Vite 8 should upgrade `@stone-js/testing` and `@stone-js/cli`; with plain `vitest`, add `plugins: [decoratorsPlugin()]` to the config.

  The new tests transform a file that uses the framework's real `@Service` decorator, import the output and read its metadata, and load the generated `stone test` config in a real Node process.

- f746174: fix(cli): `stone dev` ends with a failure when its first build fails or when its server is killed, instead of ending with `0`

  ```
  $ stone dev              # a backend target, the first build fails
  ✖ Build failed
  $ echo $?
  0                        # a dev server that never started, reported as a success
  ```

  ```
  $ stone dev              # self-hosted target; the server is killed with `kill -9`
  $ echo $?
  0                        # the same `0` as a Ctrl+C
  ```

  `stone dev` reads as a success to a script, a task runner or `npm run dev`, and it said `0` in two cases where it was not one:

  - **The first build failed (supervised targets, such as a backend app).** The command printed `Build failed`, and then returned, so the process ended with `0` having started nothing. It now ends with `1`, prints the reason once, and launches no server. A failed rebuild while the dev server is running is unchanged: it is reported and the watcher keeps waiting for the next change.
  - **The server was killed by a signal (self-hosted targets, such as React with Vite).** A child that a signal ended has no exit code, and the CLI mirrored `code ?? 0`, so a server killed by the out-of-memory killer, by `kill -9`, or by a crash ended the CLI with `0` and without a word. The CLI now tells the two apart by the signal. `SIGINT` and `SIGTERM` are what a developer, a terminal or a supervisor sends to stop a server, so they stay a stop and end with `0`, as when the CLI itself is asked to stop. Any other signal is something ending the server: the CLI says `The dev server was killed by SIGKILL.` and ends with `128 + the signal number` (137 for `SIGKILL`), which is what a shell reports.

  A supervised server that is killed by such a signal is now reported as well (`Server was killed by SIGKILL. Waiting for changes to restart…`), where it used to restart silently on the next change.

  What changes for you:

  - A script that runs `stone dev` and read `0` after a failed first build, or after the server was killed, now sees `1` or `128 + n`. Stopping the dev server with Ctrl+C or `SIGTERM` still ends with `0`.
  - `ProcessManagerOptions.onExit` now receives the signal as a second argument: `(code, signal) => void`. A callback that only takes `code` keeps working.

- 9294d57: fix(cli): a command that fails ends the process, whatever the error was

  ```
  $ stone build
  ✗ Build failed in 51ms
  [vite:react-babel] app/broken.ts: Unexpected token (1:13)
  … and the process never ends
  ```

  A failed `stone build` of a React application (`csr`, `ssr` and `ssg`) printed its error and then stayed alive until something killed it: 60 to 90 seconds measured before a test harness gave up. A deploy script under `set -e` or a CI job waits on it for as long as its own timeout. The exit status was already right (`1`); the process just never got to deliver it.

  Setting a status only takes effect once the event loop drains, and the React build does not drain. To read the routes out of the pages, the build loads its own views bundle in the CLI process, and that bundle embeds `react-dom/server.browser`, which opens a `MessageChannel` and never closes it. Measured, that port is the only resource still active after a failed build has printed its error. The comment in `ConsoleErrorHandler` blamed Vite and esbuild, which leave nothing behind, and the successful React build already works around the same port by exiting on purpose.

  The handler that exits on purpose existed, but it was registered for `CliError` only. A Babel or Rollup error is not a `CliError`, so it fell through to the adapter's handler, which prints it, resolves the status, and leaves the process to end by itself. `ConsoleErrorHandler` is now the `default` handler of the CLI, so every command ends the same way whatever it failed with.

  What changes for you:

  - A failed build exits with `1` within seconds instead of hanging. Nothing else about the status changes.
  - An error that is not a `CliError` (a bundler's error, a defect in a command) is printed as `✖` followed by its stack, once, instead of the adapter's log line with the error object dumped under it. A `CliError` still prints only its message, and a cancelled prompt still ends with `0`.
  - `stone dev`, `stone preview` and `stone test` end the same way when their own step fails, and `stone build` of a backend target is unchanged.

  The commands that succeed are untouched: the forced exit only runs on the error path.

- 8d98cca: refactor(cli): a plugin reads the canonical command name, and `stone init --starters` is `--from`

  **`StonePluginContext.command`** carried whatever the user typed after `stone`, so `stone dev`, `stone serve` and `stone p` reached a plugin as three different words, and a plugin that compared against `'preview'` missed `stone p`. It is now the name the command is registered with: `serve` for `stone dev`, `build` for `stone prod`, `preview` for `stone p`. A word that matches no registered command (a script of the project) is passed through as typed. The JSDoc listed `'dev'`, which was never the registered name.

  `@stone-js/mcp-dev` read the typed word, so `stone p` did not publish the app context. Its `DEV_COMMANDS` is now `['serve', 'preview']`.

  **`stone init`**: `--starters <link,link>` (short form `-s`) is `--from <link,link>` (`-s` stays). `--starters` is no longer read; since the argument parser ignores an unknown flag, `stone init` now stops with a message that names `--from` rather than scaffolding from the default pack without the link. `--starter <id>` is unchanged.

  ### Breaking

  - Before: a plugin received `context.command === 'dev'` for `stone dev`. After: `'serve'`. Compare against registered names only (`build`, `serve`, `preview`, `export`, `typings`, `init`, `list`, `cache`, `test`).
  - Before: `stone init my-app --starters @stone-js/blog-starters`. After: `stone init my-app --from @stone-js/blog-starters`. With `npm create`: `npm create @stone-js@latest my-app -- --from @stone-js/blog-starters`.
  - Before: `DEV_COMMANDS` of `@stone-js/mcp-dev` was `['dev', 'serve', 'preview']`. After: `['serve', 'preview']`.

- a522a97: chore: every package declares engines.node >= 22.24.0, the version the project is tested on

  Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

  ### Breaking

  - Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.

- 7f4a492: fix(filesystem): `importModule` reports a module that is there but broken, instead of answering as if it were absent

  ```
  $ cat stone.config.mjs
  export default {            # a typo: the file does not parse
  $ stone build
  ...                         # no error, no mention of the file: the defaults ran
  $ echo $?
  0
  ```

  `importModule` swallowed **every** error of the module it imported. A `stone.config` or `rollup.config` with a syntax error, an exception while it runs, or an import inside it that cannot be resolved was taken for a file that does not exist, so the CLI went on with its defaults: a build the developer did not ask for, with no word about why.

  Now the answer is only silent about the one case that is an answer, **there is no file at that path**, which resolves to `undefined` as before (that is how an optional `stone.config` stays optional). Anything else the module does wrong rejects with the original error. The check is on the path, not on the error code: Node reports a missing file and a missing import inside an existing file with the same `ERR_MODULE_NOT_FOUND`.

  The path is now turned into a URL with `pathToFileURL`, so a project in a directory whose name holds `#`, `?` or `%` loads its modules instead of silently not finding them.

  What changes for you:

  - A `stone.config.mjs` or `stone.config.js` that cannot be loaded now stops the command with `Cannot load ./stone.config.mjs: <the reason>` and a failing status. A `rollup.config.mjs` or `rollup.config.js` that cannot be loaded stops the build the same way, instead of leaving the default Rollup configuration in place. A project with no `stone.config` is unchanged.
  - A first-party plugin that advertises a CLI module which does not load is still skipped, as the plugin loader documents: a plugin is an extra, and a broken dependency must not break the build. That is the one caller that relied on the silence, and it now asks for it explicitly.
  - If you call `importModule` yourself and relied on getting `undefined` for a module that exists but fails to load, catch the rejection. A path with no file still gives `undefined`.

- 6e7d350: fix(cli): a page that shows a decorator as text is not application configuration

  With lazy views on, a `.tsx` or `.jsx` file that declares an app-level decorator (`@StoneApp`, `@Browser`, `@UseReact`, `@Configuration`, `@Provider`) must be loaded eagerly, and the build fails naming it when one is found. The check was a text scan: it blanked template literals and comments, then looked for a line that starts with one of those names. A documentation page whose JSX shows a sample as plain text, with a line starting `@StoneApp()` or `@Configuration()`, was flagged as declaring it, so the page was treated as application configuration and the static site build broke. The same went for a line inside a multi-line JSX attribute string or an ordinary string with a line continuation.

  `declaresAppLevelDecorator` now parses the file and reads the decorators attached to classes. A declaration is an app-level decorator on a class declaration or a class expression, at any depth: `export class`, `export default class`, `export @StoneApp() class`, several decorators stacked on separate lines, arguments that span lines, a decorator on the same line as `class`. The same words in JSX text, a JSX attribute, a string, a template or a comment are never a declaration. A decorator on a method or a field is not one either.

  Every file that the text scan recognised as a declaration is still recognised. Over the 1,822 `.ts`, `.tsx`, `.js` and `.mjs` files of this repository the two approaches agree on all of them. A file that cannot be parsed keeps the behaviour it always had: the text scan.

  `declaresAppLevelDecorator` takes an optional second argument, the file name, so a `.ts`, `.tsx` or `.jsx` file is parsed as what it is; `checkAppLevelDecoratorsInTsx` passes it. `findClassDecoratorNames(source, fileName)` is new and lists the decorator names attached to a class.

- bb70f6c: fix(mcp-dev): `stone mcp` keeps standard output for the protocol, and serves tools declared with a Zod schema

  `stone mcp` is an MCP server over stdio: a client reads its standard output line by line and parses each line as JSON-RPC. Two things stood in the way.

  **The banner.** The CLI prints its signature banner on stdout before every command, and `stone mcp` was no exception. A client that spawned it read a block of logo and wordmark text (239 bytes) before the first message, which is a parse error in the best case and a server given up on in the worst. `--quiet` did not help: it silences the stderr log, not the banner.

  A command can now declare that it reserves standard output, with `reservesStdout: true` in its command options (an optional field, `false` by default). The CLI's banner hook reads that declaration, so the CLI does not need to know which command serves a protocol or which package brings it. `stone mcp` declares it, and prints nothing but JSON-RPC on stdout, under its alias `m` and with or without `--quiet`. Every other command still prints the banner, once. Third-party commands that speak a protocol on stdout can use the same declaration.

  **The configuration merge.** `stone.config.mjs` is merged into the builder defaults, and the merge rebuilt every object it met as a plain copy of its own properties. An instance of a class came out of it as a plain object: its data, without its prototype. A Zod schema in a tool's `inputSchema` (`mcpDev.tools`) therefore reached the MCP SDK as "an unrecognized object", and `stone mcp` refused to start with `inputSchema must be a Zod schema or raw shape`. The merge now rebuilds plain objects and arrays only, as before (objects merge recursively, arrays concatenate), and hands everything else over as it is. A schema, a validator or a client declared in `stone.config.mjs` reaches the code that reads it unchanged.

  The new tests run the shipped CLI in a real project directory: they send `initialize`, `tools/list` and `tools/call` to `stone mcp` over stdin, check that every byte on stdout is a JSON-RPC message, and call a tool declared with a Zod schema in `stone.config.mjs`. They need the built packages (`pnpm run build:ci`, or `pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build`).

- f776e8e: fix(mcp-dev): the development tool no longer enters the browser bundle (SJ-67)

  `stone dev` joins a generated module, `plugins/mcp-dev-context.mjs`, to the modules of every entry the build writes, and that module imports `@stone-js/mcp-dev` to publish the running application's configuration. The entry a browser loads is one of those entries. The package is a Node tool (it reads and writes files, spawns processes and speaks MCP over a pipe) and had no `browser` export condition, so a bundler followed the import into all of it: the client entry of a React application loaded `node:path` and `node:fs`, and the application died before its first render with `(0, import_node_path.join) is not a function`. A production build of the same entry could not even be bundled, because the import reached `@stone-js/cli`, Vite and a native binary.

  Two changes, one for each way the import can reach a page:

  - `@stone-js/mcp-dev` has a `browser` export condition that resolves to `dist/browser.js`, an inert stand-in built from `src/browser`. It exports `publishAppContext`, the one name an application's own modules can reach, and it does nothing: no file is read or written, and nothing of the Node build is bundled. This is the same pattern as `@stone-js/node-http-adapter` and `@stone-js/node-cli-adapter`. The types are the same for both conditions, and the public surface (`api/mcp-dev.api.txt`) does not change.
  - `@stone-js/mcp-dev` is added to the default list of `stone.builder.browser.excludedModules`, next to the server adapters. The browser build of `@stone-js/use-react` removes the import from the generated module before a bundler sees it, so a development tool is not in a page at all, not even as a stand-in. A list you write yourself is added to the default one, as before.

  A real `stone dev` of a React and browser project that depends on `@stone-js/mcp-dev` now loads no Node builtin in its client entry. A bundle test resolves the package through its `exports` with the `browser` condition and fails if the bundle imports a Node builtin, the MCP SDK or the CLI.

- 54929ef: refactor: one copy of each piece of plumbing that four packages exported (#245)

  Several helpers were copied word for word into more than one package, and each copy was public. A public copy is a promise made once per package: `resolveModuleDefault` was exported by `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` and `@stone-js/realtime`, identical down to the body, and the same fault in one would have had to be fixed in four.

  - `resolveModuleDefault` (the `mod.default ?? mod` that every lazy `import('ioredis')`, `import('ws')` and `import('js-yaml')` goes through) is exported once, by `@stone-js/core`. The four modules import it from there, which they already depend on.
  - The method override of `@stone-js/node-http-adapter` and `@stone-js/gcp-cloud-functions-http-adapter` applied the same rule as `resolveHttpMethodOverride` in `@stone-js/http-core`, which the Lambda and Tencent adapters already call. Both now read the three things the rule needs from a Node request and call it, so the rule is written once. Behaviour is unchanged.
  - `@stone-js/cli` no longer exports its own `getFileHash`, a copy of the one in `@stone-js/filesystem`, which it already imports from. (`dirPath` is not a copy: it resolves a path relative to the file it is written in, so each package needs its own.)
  - The request-normalising helpers of `@stone-js/alibaba-fc-http-adapter` keep their names, which they share with `@stone-js/http-core`'s, and cannot be shared: they read Alibaba FC's plain request object, `http-core`'s read a Web request. The file now says so, and that they are in the `[internal]` tier of the surface.

  Breaking: Before, `resolveModuleDefault` could be imported from `@stone-js/cache`, `@stone-js/config-source`, `@stone-js/queue` or `@stone-js/realtime`, and `getFileHash` from `@stone-js/cli`. After, import `resolveModuleDefault` from `@stone-js/core` and `getFileHash` from `@stone-js/filesystem`. Nothing documents these as public API.

- 6c1b4e1: fix(cli): the browser environment file carries every value of `.env.public`, whatever it contains

  `environments.js`, the file the browser runs before the application to fill `window.process.env`, was written by pasting the JSON of the variables between two apostrophes: `JSON.parse('{...}')`. A value with an apostrophe (`APP_TITLE="L'équipe"`) ended the string early, a line break or a backslash made the JSON invalid, and in every case the file threw when the browser ran it, so no public variable reached the application and nothing said why.

  The JSON text is now written as a JavaScript string literal of its own, so any value goes through to the letter. The file keeps the same shape and the same name, and a project with plain values sees no change.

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

- 1fd6b6c: fix(cli): a signal ends the CLI the way its command needs, and `stone dev` no longer leaves its server running

  ```
  $ stone build &          # a SIGTERM arrives in the middle of the build
  $ wait; echo $?
  0                        # a half-written dist/, reported as a success
  ```

  `bin/stone.mjs` ended the process with status `0` on every `SIGINT` and `SIGTERM`, before any command had a say. Two things followed from it:

  - **An interrupted build was a success.** A `SIGTERM` in the middle of `stone build` (a CI timeout, a supervisor, `kill`) ended with `0` and an incomplete `dist/`, so a script under `set -e` carried on with it. The same `0` overwrote the `1` of a build that had already failed and was stuck.
  - **`stone dev` left its server running.** The parent ended with `0` in about a second, and the server it had launched (`.stone/server.mjs dev`) stayed up with no parent. `ProcessManager` has its own `SIGINT`/`SIGTERM` handlers that stop the child, but the entry point's handler was registered first and left the process before they could run.

  The status of a signal is not the same for every command, and the command knows which it is, so the decision now lives in one place (`src/shutdown.ts`) instead of in a handler that cannot tell:

  - **The entry point installs the default**, `listenForShutdown()`: the process leaves with `128 + the signal number`, 130 for `SIGINT` and 143 for `SIGTERM`, which is what a shell reports for a process a signal killed. An interrupted build is an interruption, never a success.
  - **A command that keeps something running takes its stop over**, `ownShutdown(stop)`: it stops what it launched, waits until it is gone (forcing it with `SIGKILL` after five seconds if it ignores the request), and leaves with `0`. That is `stone dev` (also when the signal arrives during its first build), `stone preview`, `stone test --watch` and `stone typings --watch`: a server or a watch that is stopped did what it was asked, and a status other than `0` there only makes `npm run dev` print an error report. A second Ctrl+C while the stop is in progress is ignored rather than leaving the server behind.

  What changes for you:

  - **Visible, and the one thing to check in a script:** an interrupted `stone build`, and an interrupted one-off `stone test` or `stone typings`, now end with 130 or 143 where they used to end with `0`. A script that read the `0` of an interrupted build as success was reading the wrong thing, but it will see the difference.
  - After `Ctrl+C` or `SIGTERM` on `stone dev`, nothing is left listening on the port. Nothing changes in the status (`0`).
  - `stone preview` runs through `ProcessManager` now, so it shares the same stop, with the same `SIGKILL` fallback.
  - New exports from `@stone-js/cli`: `listenForShutdown`, `ownShutdown` and `stopChild`. `ProcessManager` accepts a `cwd` option.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- 407f9ce: fix(create): a project scaffolded from the published starters has its .gitignore

  `npm pack` never includes a `.gitignore`, wherever it sits in a package. The published `@stone-js/starters` and `@stone-js/blog-starters` tarballs therefore had none, and a project made with `npm create @stone-js` started without one. Its initial commit (`stone init` runs `git add .` after installing the dependencies) then contained the whole of `node_modules`: 11,620 files out of 11,627 for the basic service starter.

  The two starter packages now stage each starter's `.gitignore` as `_gitignore` around a pack (`prepack` copies, `postpack` removes), and `materializeStarter` gives the file its name back, in place, for every starter including the nested ones of the monorepo starter. A starter linked from git or a local folder keeps its real `.gitignore`, which wins if both exist. A starter with no ignore file at all gets a safe default (`node_modules`, `dist`, `.stone`, `.env`, `coverage`, logs), so a project never starts without one.

  The staged copies cannot leave the working tree dirty: `postpack` removes them, `prepack` clears any a failed pack left behind, and the repository's `.gitignore` lists `_gitignore`.

  The new tests pack a starter package with the real `npm pack`, install the tarball, and scaffold a service starter, a React starter and a monorepo starter from what npm installed. Without the change the same tests fail with the missing `.gitignore`.

- dde13cf: fix(cli): `stone dev` stops the application it started when it is stopped

  A `stone dev` that received `SIGINT`, `SIGTERM` or `SIGHUP` exited and left its application running, with the port still busy. The next `stone dev` then failed with `EADDRINUSE`, or worse, answered from the old build.

  The entry point (`bin/stone.mjs`) exited on those signals before anything else could react: its listener was added first, so it ran first, and `ProcessManager`'s own handler, the one that stops the child and waits for it, never ran. Ctrl+C in a terminal hid it, because the terminal signals the whole process group and the application stopped on its own. A signal sent to the parent alone (a process manager, a container stop, a CI timeout, `kill`) did not.

  - The entry point no longer exits underneath a command that supervises a process. `ProcessManager` marks its handler, the entry point leaves the shutdown to it, and the parent exits only once the child is gone. A second signal still leaves at once.
  - `ProcessManager` handles `SIGHUP` too (a closed terminal), and waits for a child after `SIGKILL` instead of assuming it is dead. A signal that arrives while a restart is waiting for the old child waits for that child as well.
  - Whatever way the parent leaves (a second signal, `process.exit`, a crash), a child still running is killed on the way out. It only ever signals the processes it spawned, never one found by name or by port.

  The new test starts a real `stone dev` on a tiny application, signals it, and checks that the child is gone before the parent is, that the port is free, and that a process `stone dev` did not start is left alone. Windows has no `SIGTERM` to handle (the child is terminated outright), so that test runs on POSIX only.

- bd5c22b: fix(cli): `stone.env` follows the command that is running

  `stone.env` defaults to `production` and nothing ever changed it, so an application running under `stone dev` reported `production`. Anything that reads `stone.env` was affected, including the `stone_app` introspection tool of `@stone-js/mcp-dev`, which showed a development server as a production one.

  The kernel must not read `NODE_ENV` (it also runs in a browser and on edge runtimes), but the CLI knows which command is running. `stone dev` (and its alias `stone serve`) now contributes `development`, as a generated module joined to the application's modules like every other build contribution.

  The value is contributed as a configuration at the lowest priority (`ConfigurationPriority.Sources`), not as a raw blueprint statement: a raw statement lands in the entry's own `configure` step, which runs after every application configuration and would override what the application chose. At the lowest priority, every application configuration runs after it, so a value the application sets itself is never overridden, in either direction. It also only replaces the framework default (or the absence of a value), so an `env` such as `test` declared on `defineStoneApp` or `@StoneApp` stays.

  `stone build` adds nothing: a production build keeps the default, `production`, and carries no code that decides otherwise. `stone preview` and custom commands imply nothing either.

  One case cannot be told apart: an explicit `production` declared on `defineStoneApp` or `@StoneApp` is the same value as the default once the two are merged, so `stone dev` replaces it. To keep `production` under `stone dev`, set `stone.env` in a `@Configuration` or `defineConfig`. The Environment page of the documentation says so.

  An application that wants development under `stone dev` needs to do nothing. One that relied on `stone.env` being `production` under `stone dev` should pin it in a configuration.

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

- Updated dependencies [9db4d2c]
- Updated dependencies [9a6cf27]
- Updated dependencies [800d94a]
- Updated dependencies [a15b7e7]
- Updated dependencies [c1b49e7]
- Updated dependencies [2d1e521]
- Updated dependencies [a5dd947]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [57a2979]
- Updated dependencies [2680434]
- Updated dependencies [ea807fa]
- Updated dependencies [2680434]
- Updated dependencies [0bd2ce5]
- Updated dependencies [10e9121]
- Updated dependencies [23d332c]
- Updated dependencies [a522a97]
- Updated dependencies [a522a97]
- Updated dependencies [a522a97]
- Updated dependencies [3e4bfb2]
- Updated dependencies [b413515]
- Updated dependencies [7f4a492]
- Updated dependencies [0bff285]
- Updated dependencies [bb70f6c]
- Updated dependencies [541a050]
- Updated dependencies [54929ef]
- Updated dependencies [73fd240]
- Updated dependencies [9f64c82]
- Updated dependencies [7581329]
- Updated dependencies [9b07a4e]
- Updated dependencies [dbbe0bf]
- Updated dependencies [4823864]
- Updated dependencies [dbbe0bf]
- Updated dependencies [b1826b0]
- Updated dependencies [3606b86]
- Updated dependencies [834ef64]
- Updated dependencies [f002aaf]
- Updated dependencies [e57d8bb]
- Updated dependencies [f49e091]
- Updated dependencies [c4a56a8]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/node-cli-adapter@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/router@0.8.21
  - @stone-js/filesystem@0.8.21
  - @stone-js/pipeline@0.8.21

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

- e3eaa2d: fix(cli): a plugin's generated file outlives the build that swept its scratch

  ```
  ENOENT: no such file or directory, open '.stone/tmp/plugins/i18n.mjs'
      at LoadPluginContext.load (@stone-js/use-react/dist/cli.js)
      at EnvironmentPluginContainer.load (vite)
  ```

  Reported from a running development server, and the cause is a contradiction between two contracts of ours. `.stone/tmp` is scratch for a build: `BuildTerminatingMiddleware` **deletes it when the build ends**, which is right for something consumed by a bundler and thrown away. But what a plugin generates is imported by the application, so a development server keeps loading it for the whole session, on demand, at transform time. A build finishing next to a dev server therefore removed a module Vite was still serving, in a session that was working a second earlier.

  `context.writeFile` now writes under `.stone` instead of `.stone/tmp`, so the conventional `plugins/i18n.mjs` lands at `.stone/plugins/i18n.mjs`, which no build sweeps.

  **And `.stone/plugins` is emptied at the start of every run**, never at the end. That is the other half: a directory that outlives a build could serve a module written by a plugin that has since been uninstalled, and an application would keep booting on it. Emptying happens before the plugins run, and even when none are loaded, because a stale file outliving its plugin is exactly the case it exists for.

  Nothing changes for a plugin author: `writeFile('plugins/x.mjs')` and `addModule('./plugins/x.mjs')` are written exactly as before. A contributed specifier is still rewritten for whichever entry imports it, and that rewriting now spans two directories instead of one, which a test pins: the same contributed path reaches the same file from a production entry in `.stone/tmp` and from a development entry in `.stone`.

  The three first-party plugins that generate a module, `@stone-js/i18n`, `@stone-js/openapi` and `@stone-js/mcp-dev`, are untouched.

- Updated dependencies [998a38c]
  - @stone-js/filesystem@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/pipeline@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/router@0.8.20
  - @stone-js/node-cli-adapter@0.8.20

## 0.8.19

### Patch Changes

- de9865b: feat(testing): the decorator semantics a runner needs, published

  A project that keeps its own Vitest config, a monorepo with one shared config or an application running unit tests straight from Vitest, does not go through `stone test` and fails on the first decorated class it imports:

  ```
  SetupError: Class decorators must be used with the 2023-11 decorators proposal.
  ```

  The fix is two options, and until now they lived in a private method of a CLI command, so every such project had to rediscover them by reading our source or by hitting the error. They are published:

  ```ts
  import { defineConfig } from "vitest/config";
  import { decoratorSemantics } from "@stone-js/testing/vitest";

  export default defineConfig({
    esbuild: decoratorSemantics,
    test: { globals: true, include: ["tests/**/*.spec.ts"] },
  });
  ```

  Its own entry point, `@stone-js/testing/vitest`, because a runner config is loaded before anything else and has no business pulling the test client, the adapter and their platform peers with it. Verified on a scaffolded application: a decorated class fails under a bare `vitest run` and passes with that import and nothing else.

  `stone test` still writes the same two options into the config it generates, and keeps writing them out rather than importing them, because a CLI generating a config must not require a package the project may not have installed. The two are held together by a test on each side asserting the same value, so they cannot drift into two answers.

  This buys the decorators and nothing more. `.env.test` loaded before the runner starts, and the build's own file set handed to the test process, are what `stone test` adds on top, so an integration suite is still better off going through it.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [859d6ed]
  - @stone-js/core@0.8.19
  - @stone-js/pipeline@0.8.19
  - @stone-js/filesystem@0.8.19
  - @stone-js/node-cli-adapter@0.8.19
  - @stone-js/router@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/core@0.8.18
- @stone-js/pipeline@0.8.18
- @stone-js/config@0.8.18
- @stone-js/filesystem@0.8.18
- @stone-js/router@0.8.18
- @stone-js/node-cli-adapter@0.8.18

## 0.8.17

### Patch Changes

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/filesystem@0.8.17
  - @stone-js/node-cli-adapter@0.8.17
  - @stone-js/router@0.8.17
  - @stone-js/pipeline@0.8.17
  - @stone-js/config@0.8.17

## 0.8.16

### Patch Changes

- Updated dependencies [7b78b7a]
- Updated dependencies [324b985]
- Updated dependencies [6d3a36e]
  - @stone-js/router@0.8.16
  - @stone-js/core@0.8.16
  - @stone-js/pipeline@0.8.16
  - @stone-js/config@0.8.16
  - @stone-js/filesystem@0.8.16
  - @stone-js/node-cli-adapter@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/core@0.8.15
- @stone-js/pipeline@0.8.15
- @stone-js/config@0.8.15
- @stone-js/filesystem@0.8.15
- @stone-js/router@0.8.15
- @stone-js/node-cli-adapter@0.8.15

## 0.8.14

### Patch Changes

- 311d395: fix(cli): the scaffolder offers what the framework ships, and puts a test runner where it belongs

  **Fifteen published packages were invisible to `npx @stone-js/create`.** A whole wave of modules
  shipped and the questionnaire never learned about them: validation, resources, openapi, auth, authz,
  i18n, store, cache, queue, event-bus, realtime, cloud-file, telemetry, and both mobile packages. A
  list that only grows by hand stops matching what exists, and the only sign was that nobody could pick
  them.

  They are grouped now, so the list reads by what a module is for rather than by when it was added:
  frontend, mobile, domain and API, infrastructure, then the runtimes. `@stone-js/testing` and
  `@stone-js/mcp-dev` are deliberately absent, being development tools rather than parts of an
  application.

  **And the test runner was being installed as a runtime dependency.** `npm install vitest
@vitest/coverage-v8`, with no `--save-dev`, so a deployed application shipped its test runner, and a
  starter that already declared Vitest in `devDependencies` had it moved into `dependencies` by the
  scaffold. Runtime modules and test tooling are installed separately now, the second with the flag
  each package manager spells its own way.

  One thing that did not change, and is now covered: a runner named in the configuration rather than
  chosen at the prompt is still installed, and only Vitest brings a coverage provider along.

- Updated dependencies [ed1bdb8]
- Updated dependencies [a67a77b]
  - @stone-js/router@0.8.14
  - @stone-js/node-cli-adapter@0.8.14
  - @stone-js/core@0.8.14
  - @stone-js/filesystem@0.8.14
  - @stone-js/pipeline@0.8.14
  - @stone-js/config@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/core@0.8.13
- @stone-js/pipeline@0.8.13
- @stone-js/config@0.8.13
- @stone-js/filesystem@0.8.13
- @stone-js/router@0.8.13
- @stone-js/node-cli-adapter@0.8.13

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

- 4c50bc6: fix(cli): `stone test` could not discover modules in an installed project

  `npm test` failed in every scaffolded project, on the first run, with an error about the
  application's own entry file:

  ```
  Unknown file extension ".tsx" for /path/to/app/Application.tsx
  ```

  `createTestApp()` discovers an application's modules by importing them at run time, which is what
  lets a test boot the same files the build builds instead of a list that drifts. Vitest externalises
  anything resolved from `node_modules`, and an externalised module's `import()` is Node's own, which
  cannot load a `.ts` or `.tsx` file. So the discovery could not import the very files it found.

  `stone test` now inlines `@stone-js/testing` in the runner config it generates, which puts those
  imports back through Vite's transform.

  **Why it shipped, which is the part worth keeping.** Inside this repository `@stone-js/testing` is a
  workspace link, and Vitest inlines linked packages by default. Every lab application and every
  framework suite therefore passed, on every CI run, while every project installing from the registry
  hit it on its first `npm test`. A monorepo cannot see this class of bug from the inside; it was found
  by installing a published starter from the registry and running its tests, which is now worth doing
  deliberately.

- Updated dependencies [c971168]
  - @stone-js/core@0.8.12
  - @stone-js/filesystem@0.8.12
  - @stone-js/node-cli-adapter@0.8.12
  - @stone-js/router@0.8.12
  - @stone-js/pipeline@0.8.12
  - @stone-js/config@0.8.12

## 0.8.11

### Patch Changes

- b2ff332: feat(use-react-native): a native application stops listing its modules

  A web application never lists its pages: the build collects them. A native one had to, and that
  was the last place the mobile story asked for something the other platforms do not. The reason was
  never conceptual, it was the bundler: collection is a bundler question, the web build asks Vite for
  `import.meta.glob`, and Metro has no such thing and would not understand one.

  So the question is answered before any bundler runs. `withStone` wraps a Metro configuration,
  collects everything under `app/` and writes `.stone/modules.ts`: real static imports, which is what
  Metro needs to see, extensionless so per-platform files (`HomePage.ios.tsx`) still win as they
  would for hand-written code, and sorted so the file is byte-identical between two runs on the same
  tree. Only rewritten when it changed, because Metro watches what it bundles and an identical
  rewrite would ask it to reload for nothing.

  ```js
  // metro.config.js
  const { getDefaultConfig } = require("expo/metro-config");
  const { withStone } = require("@stone-js/use-react-native/metro");

  module.exports = withStone(getDefaultConfig(__dirname), __dirname);
  ```

  ```ts
  import { modules } from "./.stone/modules";

  stoneApp({ modules }).run();
  ```

  **It hooks into `metro.config.js` on purpose.** Metro loads that file whatever brought it up, so
  `expo start`, `expo run:ios` and an EAS build all get the generation without anyone remembering to
  ask. A command could not make that claim. It runs at Metro start rather than continuously, so
  adding a page to a running dev server means restarting it; editing one needs nothing.

  **And the CLI gains a `native` target**, auto-discovered from this package, so there is one
  vocabulary across platforms: `stone dev native` and `stone build native` collect the modules and
  hand the rest to `expo start` and `expo export`. Deliberately thin: Expo and Metro own native
  bundling, and producing an installable application stays `expo run:ios` or an EAS build, which need
  a native toolchain and are better commands than a wrapper would be. It is also the first target
  registered by a module rather than by the CLI, which is what the registered-targets work was for.

  **One CLI change, and it removes the last hardcoded path from a command.** A `self-hosted` target
  now declares what `stone serve` should launch, through `devEntry`, exactly as it already declared
  where `stone preview` starts from. The React target names its generated Vite server; the native
  one names nothing, because Expo's own process is the dev server and there is nothing left to
  supervise. `stone serve` no longer knows any target's file layout.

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

- Updated dependencies [13cebd1]
  - @stone-js/core@0.8.11
  - @stone-js/filesystem@0.8.11
  - @stone-js/node-cli-adapter@0.8.11
  - @stone-js/router@0.8.11
  - @stone-js/pipeline@0.8.11
  - @stone-js/config@0.8.11

## 0.8.10

### Patch Changes

- f493bc1: refactor(cli)!: build targets are registered, not hard-coded

  The CLI knew its two targets by name. Six commands asked `isReactApp()` and then instantiated
  `ReactBuilder` or `ServerBuilder` themselves, which meant a module could not own its own build:
  adding a target required changing the CLI.

  A target is now a declaration under `stone.builder.builders.<name>`:

  ```ts
  {
    target: 'acme',
    priority: 20,
    match: (blueprint, event) => true,     // detection only
    resolver: (context) => new AcmeBuilder(context),
    devMode: 'self-hosted',
    previewEntry: (blueprint) => 'dist/acme.mjs'
  }
  ```

  The commands resolve whichever target answers and drive it. Every step (`build`, `dev`,
  `preview`, `console`, `export`, `watchFiles`) is optional, and a command says which step a
  target does not support instead of failing on an undefined call.

  **`react` and `server` are registered through that same key.** If the first-party targets kept a
  private path, the public one would not be worth much, and both are destined to move out: React
  into `@stone-js/use-react`, the backend build into whichever package owns service builds. When
  they do, nothing here is replaced, only removed.

  Two things the commands used to know about targets became things a target declares, so
  `stone serve` and `stone preview` no longer branch on a name:

  - `devMode`: `supervised` (the CLI watches, rebuilds and restarts) or `self-hosted` (the
    builder's own dev server reloads itself, and the CLI follows its exit code). Vite and Expo are
    self-hosted; a backend build is not.
  - `previewEntry`: where `stone preview` starts the built application from.

  **Behaviour is unchanged for existing projects.** Precedence is the one the CLI already used:
  `--target` wins, then `stone.builder.target`, then detection, with the backend target answering
  last. Two things are more forgiving than before: an empty target (an empty positional from
  yargs, an empty string in a config) now means "nothing was named" instead of naming a target
  that cannot exist, and `--target` accepts any registered name rather than a closed list of two,
  with an unknown one rejected by an error that lists the real ones.

  `BuilderConfig.target` widens from `'react' | 'service'` to `string` for the same reason: a
  closed union could not name a target the CLI does not ship.

- 8760d1c: fix: a build that fails says so, and a shutdown that starts finishes

  Four silent failures, all of the same shape: something reported success, or reported nothing, while the process was in a state nobody asked for.

  - `stone build --ssg` wrote whatever a page answered, including an error body, and exited `0`. A pre-render is an HTTP request, so a page that throws answers 500, and that HTML was published as the page. The build now stops, names every page it could not render and what it answered, and writes nothing at all.
  - A failed CLI command resolved exit `1` and then hung forever: build tooling leaves handles behind, which is why a successful build already exits deliberately. The failing path now does the same, so CI sees the failure instead of a timeout.
  - SSG left its pre-render server behind when the app shut down gracefully, and the open pipes kept the CLI alive. It now waits for the child to go, and forces it when it does not.
  - `@stone-js/node-http-adapter` closed the server on `SIGINT`/`SIGTERM` and waited for every socket, so an idle keep-alive connection held the process open forever and an orchestrator had to hard-kill a container that promised to leave. Idle connections are closed at once, requests in flight get `shutdownGracePeriod` (10s by default), and the process exits either way.
  - `@stone-js/node-ws-adapter` could not stop while anyone was connected, which is a realtime server's normal state. Clients are now asked to leave with `1001 Going away` and dropped after the grace period.

- Updated dependencies [18644c8]
- Updated dependencies [9f074f8]
- Updated dependencies [318cbf5]
  - @stone-js/router@0.8.10
  - @stone-js/use-react@0.8.10
  - @stone-js/core@0.8.10
  - @stone-js/filesystem@0.8.10
  - @stone-js/node-cli-adapter@0.8.10
  - @stone-js/pipeline@0.8.10
  - @stone-js/config@0.8.10

## 0.8.9

### Patch Changes

- d47b2ee: Report a cancelled scaffold as the decision it is, not as a crash.

  Answering `no` to the final confirmation of `npm create @stone-js` ended the run with `✖`, an
  `npm error` wall and a debug-log path, for doing exactly what the prompt offered. Cancellation now
  travels as its own `CancellationError`, which the console error handler prints as one neutral line
  and turns into exit `0`. Genuine failures keep exiting non-zero, which is the defect the previous
  change fixed and this one had to preserve.

  Interrupting a prompt with Ctrl-C is covered by the same path. It was worse than a noisy exit:
  `prompts` resolves with nothing rather than ending the process, so the questionnaire carried on
  asking and would scaffold from answers nobody gave. An abandoned prompt now stops the run, while an
  empty answer stays a real answer.

- 995f2c7: The build manifest is configured with `defineBuilderConfig`.

  `@stone-js/cli` exported `defineConfig`, and so does `@stone-js/core` — one shapes the build, the
  other configures the application. The clash read fine in a document and badly in an editor: both
  packages sit in the same project, so an auto-import could pick the build one inside `app/`, where the
  application would simply never read what it returned. A silent misconfiguration is a poor price for a
  shared word.

  The name now matches what it writes: `stone.builder.*`, typed `BuilderConfig`. Rename the import in
  `stone.config.mjs` and nothing else changes.

  ```js
  import { defineBuilderConfig } from "@stone-js/cli";

  export default defineBuilderConfig({ rendering: "ssg" });
  ```

- e149263: fix: `.mcp.json` launches the CLI through `npx`, and vendor cycles stop flooding the build

  - **`@stone-js/mcp-dev`**: `stone mcp --init` wrote `{ "command": "stone", "args": ["mcp"] }`. Since `@stone-js/cli` is a project dev dependency, the bare `stone` only resolves with a global install, so the server an agent spawned failed with ENOENT on a normal project. The entry now goes through `npx`, which finds the project-local binary first and a global one otherwise.
  - **`@stone-js/cli`**: circular-dependency warnings coming from `node_modules` are now filtered on every build path, not just one. A React app bundles its dependencies into the SSR build (`ssr.noExternal`), so reaching the MCP SDK printed around twenty warnings from `zod` and `zod-to-json-schema` on an otherwise successful build, which reads as a failure. Cycles in your own code still warn, because those are actionable.
  - **`@stone-js/config-source`**: the optional `js-yaml` peer floor moves to `^4.3.1`, the patched line for the quadratic-CPU advisory.

- 5e01789: fix(i18n): the zero-config path actually works, and `@I18n()` enables it in one line

  Verified end to end on a real app (`@I18n()` + `app/i18n/<locale>/translation.json`, nothing else): the catalogs are discovered, the locale is resolved from the request, and translations render. Three defects stood between the module and that promise, each of which alone made every translation return its key, which reads exactly like a missing catalogue.

  - **The CLI plugin was never discovered.** Auto-discovery reads the default export of the bundle named by `stone.cliPlugin`, and `multi-entry` re-exports named exports only, so the plugin's `export default` silently vanished from `dist/cli.js`. The shared build gained a `multiEntry` opt-out, which the CLI-plugin build now uses.
  - **The generated module configured nothing.** It emitted `defineConfig(defineI18n({...}))`, but `defineI18n` returns an unwrapped `{ i18n }` fragment while `defineConfig` expects a function or an object carrying `configure`, so `configure` resolved to a no-op. It now emits a plain `stone`-wrapped blueprint, which the module scan applies directly. The README and docs page taught the same broken pattern and are corrected.
  - **Lazy catalogs broke the server build.** Lazy loaders are dynamic imports, and a server artefact is a single file, so Rollup failed with "when building multiple chunks, the output.dir option must be used". Server outputs now set `inlineDynamicImports`, which fixes any dynamic import in an app, not only i18n.

  **New `@I18n()` decorator**, matching every other module (`@Cache`, `@Realtime`, `@Queue`). The service class is renamed `I18nManager` to free the bare name, exactly as `CacheManager` and `RealtimeManager` do: update `I18n` to `I18nManager` where you import the service (the container aliases `i18n` / `I18n` are unchanged, so `constructor ({ i18n })` keeps working).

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

- 5e01789: fix(deps): clear the nanoid advisory reached through vite and postcss

  `pnpm audit --audit-level=high` failed on `nanoid <3.3.18` (custom generators can loop indefinitely when size is zero), reached through `vite > postcss > nanoid`. Pinned with a caret inside its major line, as every override in this repository must be: an open-ended `>=` lets pnpm jump major and has twice installed something worse than what it was fixing.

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

- d458bc8: fix(cli): stop warning about optional peers the project did not install

  Every consumer build printed `"js-yaml" is imported by "@stone-js/config-source" but could not be resolved - treating it as an external dependency`, even with no YAML source in sight. The import is already lazy; Rollup simply sees a specifier it cannot resolve.

  Nine packages ship optional peers (`js-yaml`, `ioredis`, `ws`, the AWS/GCP/Azure SDKs...), each imported behind the branch that needs it so an app pays only for what it uses, so the same noise appeared for cache, queue, realtime, cloud-file, event-bus and the WebSocket adapters. The builder now treats an optional peer as external exactly when the project has not installed it, which is what the warning suggested anyway. An installed optional peer keeps its normal resolution.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- e22c9d5: Expand dynamic segments at SSG time from declared values (`ssg.params`).

  SSG discovery skipped any parameterized path, which one common pattern turned into a total loss: a
  parameterized router prefix. A localized site setting `stone.router.prefix` to `/:lang?` puts a
  dynamic segment on _every_ route, so every route was skipped and auto-discovery went from all pages
  to none, leaving the developer to hand-write the whole `pages × locales` grid the framework already
  knew.

  `ssg.params` gives a segment its values and the path expands instead:

  ```js
  ssg: {
    params: {
      lang: ["en", "fr"];
    }
  } // /:lang?/about -> /about, /en/about, /fr/about
  ```

  An optional segment also yields the path without it, canonical form first, which reproduces the
  bare-path-plus-prefixed-twins grid from a single declaration. Several segments expand as a cartesian
  product, a repeated segment stays consistent with itself, and a declared value that contradicts its
  own segment constraint fails the build rather than pre-rendering a path the router can never match.

  Paths that still cannot be expanded behave exactly as before, but are now reported once with the
  segments they would need, so a site can no longer pre-render a fraction of itself in silence.
  `ssg.routes` is unchanged and still additive.

- 2ed390b: `stone test`: run the suite from the same config file as everything else.

  Tests are a context like any other, so they are configured where every other context is. A project
  declares its test run in `stone.config.mjs` under `test` — `include`, `envFile`, `pattern`, and a raw
  `vitest` escape hatch merged over the defaults, exactly as `vite` and `rollup` are — instead of
  keeping a second config file in sync with the first.

  Two things this does that a bare runner cannot. It loads `.env.test` **before** the runner starts, so
  a value read at module load (a `@Configuration` calling `getString`) actually sees it; loading the
  same file from inside a test is too late, the imports have already run. And it hands the test process
  the file set the build uses, so `createTestApp()` discovers exactly what ships.

  Vitest is imported lazily from the project rather than bundled: an application pins its own runner
  version, and one that does not test carries none. A project without it gets a line telling it what to
  install, not a module-resolution error.

  `stone test` answers to `-t`, the letter going to the command a developer types all day.
  **`stone typings` moves from `-t` to `-ty`**; its full name is unchanged, and nothing in the starters
  or the docs used the short form.

- 2ed390b: `stone test` spawns the runner, and pins the decorator semantics the framework runs on.

  Verified against a real application rather than a mock, which surfaced two defects in the first
  design. Importing Vitest's Node API joined two module graphs: this package is bundled, so a runner it
  does not depend on was bundled with it and broke with `esbuildVersion is not defined` — nothing to do
  with the project's tests, and reported as "Vitest is not installed", which was false. The runner is
  now a child process, resolved from the project: it owns its exit code and its watch loop, and a
  missing binary is diagnosed by looking for it rather than by catching an import.

  The generated config lands in `.stone/vitest.config.mjs`, readable when a run surprises you, and it
  pins TC39 stage-3 decorators for the transform. A project's `tsconfig.json` keeps
  `experimentalDecorators: true`, which is what TypeScript's checker wants and what the build overrides
  with Babel `version: '2023-11'` afterwards. A test runner transpiles instead of building, so without
  this it emitted the legacy form and every decorated class failed to boot. Class fields are pinned to
  the same spec semantics the build uses.

  `@stone-js/testing` also stops crashing when an application produces no response: attaching the body
  readers to a non-object threw inside the harness and buried the real reason.

- 46572b2: Fail the build when a .tsx file carries app-level decorators (@StoneApp, @Browser, @UseReact, @Configuration, @Provider) and lazy views are on. The check runs in GenerateClientFileMiddleware and throws a CliError that names the file and explains the fix.
- Updated dependencies [617bfc6]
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
- Updated dependencies [2ed390b]
  - @stone-js/node-cli-adapter@0.8.9
  - @stone-js/config@0.8.9
  - @stone-js/core@0.8.9
  - @stone-js/filesystem@0.8.9
  - @stone-js/pipeline@0.8.9
  - @stone-js/router@0.8.9
  - @stone-js/use-react@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/core@0.8.8
- @stone-js/pipeline@0.8.8
- @stone-js/config@0.8.8
- @stone-js/filesystem@0.8.8
- @stone-js/router@0.8.8
- @stone-js/node-cli-adapter@0.8.8
- @stone-js/use-react@0.8.8

## 0.8.7

### Patch Changes

- 1ffedac: fix(cli): scaffold an exact starter with `--starter <id>`

  Every published starter command was broken: `--starters` takes provider _links_, so passing a starter id (`--starters basic-react-declarative`) asked npm for a package that does not exist and failed with a 404.

  - New `--starter <id>` flag: scaffolds that starter and skips the starter question. `--starters <links>` keeps its meaning (packages that declare starters).
  - The questionnaire answers are now merged into the blueprint instead of replacing it, so `--starters` links are no longer erased mid-run. Combining a link with an id (`--starters @stone-js/blog-starters --starter realtime-chat`) previously scaffolded an unrelated starter without warning.
  - An explicitly requested starter that matches nothing now fails and lists the available ids, instead of silently scaffolding the first one available.
  - A link that cannot be installed explains that `--starters` expects a package or git link, and points to `--starter` when the value looks like an id.
  - `stone init` no longer swallows failures: it exits non-zero, so scripts and CI can detect a broken scaffold.
  - The banner now shows the framework version on every command (it fell back to an empty slot, since nothing sets `stone.builder.version` and `init` has no project to read one from).
  - @stone-js/core@0.8.7
  - @stone-js/pipeline@0.8.7
  - @stone-js/config@0.8.7
  - @stone-js/filesystem@0.8.7
  - @stone-js/router@0.8.7
  - @stone-js/node-cli-adapter@0.8.7
  - @stone-js/use-react@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/core@0.8.6
- @stone-js/pipeline@0.8.6
- @stone-js/config@0.8.6
- @stone-js/filesystem@0.8.6
- @stone-js/router@0.8.6
- @stone-js/node-cli-adapter@0.8.6
- @stone-js/use-react@0.8.6

## 0.8.5

### Patch Changes

- 64518fa: Remove deprecated build-tooling dependencies from scaffolded apps. `@rollup/plugin-multi-entry`
  (which pulled `matched` → `glob@7` → `inflight`, the memory-leaking, deprecated chain) is replaced
  at runtime by a tiny built-in virtual-entry plugin and kept only as a dev dependency for building
  the CLI itself; and the CLI's `glob` dependency is bumped to v11. A fresh `stone` app therefore
  installs with no `inflight` / `glob@7` / deprecated `glob@10` warnings. Since glob v11 requires it,
  the CLI now needs Node >= 20.11 (Node 18 is end-of-life).

  The built-in bundler also fixes Rollup's "Conflicting namespaces … will be ignored" warning: it
  re-exports each app file's members under a unique per-file alias, so two files exporting the same
  name (e.g. every i18n bundle exporting `common`, or two handlers exporting `routes`) no longer
  collide, and none is silently dropped from the module graph. Glob negation in the build input
  (e.g. `!app/i18n/**`) is supported too.

  - @stone-js/core@0.8.5
  - @stone-js/pipeline@0.8.5
  - @stone-js/config@0.8.5
  - @stone-js/filesystem@0.8.5
  - @stone-js/router@0.8.5
  - @stone-js/node-cli-adapter@0.8.5
  - @stone-js/use-react@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/core@0.8.4
- @stone-js/pipeline@0.8.4
- @stone-js/config@0.8.4
- @stone-js/filesystem@0.8.4
- @stone-js/router@0.8.4
- @stone-js/node-cli-adapter@0.8.4
- @stone-js/use-react@0.8.4

## 0.8.3

### Patch Changes

- 2e561e8: Improve the `stone init` create-app experience.

  - Signature everywhere: the « Le Portail » banner (logo + wordmark + version) now prints on every
    command, not just `build`/`serve`, via a single lifecycle hook (the duplicated per-command
    banners are gone, so it shows exactly once).
  - Starters from the collection: `stone init` lists the individual starters declared in the fetched
    package's `stone.starters` manifest (title, description, tags), instead of treating the whole
    repository as one template. The default source is now the lightweight `@stone-js/starters` npm
    package (published alongside the framework and version-locked to it), so `stone init` no longer
    clones the whole monorepo. The selector stays fully agnostic: `--starters` still accepts any
    local path, npm package or git/github link.
  - Fix module integration: selected Stone modules were installed by the package manager and then
    silently dropped, because the finalize step rewrote the pre-install copy of `package.json`. The
    freshly-installed manifest is now re-read, so the chosen modules land correctly in the new app.
  - A wider module picker: the full adapter range (Node HTTP/CLI/WS, AWS, Azure, GCP, Tencent,
    Alibaba, edge, fetch, browser) plus React and the view engine.
  - @stone-js/core@0.8.3
  - @stone-js/pipeline@0.8.3
  - @stone-js/config@0.8.3
  - @stone-js/filesystem@0.8.3
  - @stone-js/router@0.8.3
  - @stone-js/node-cli-adapter@0.8.3
  - @stone-js/use-react@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [d7f213c]
  - @stone-js/core@0.8.2
  - @stone-js/filesystem@0.8.2
  - @stone-js/node-cli-adapter@0.8.2
  - @stone-js/router@0.8.2
  - @stone-js/use-react@0.8.2
  - @stone-js/pipeline@0.8.2
  - @stone-js/config@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies
  - @stone-js/core@0.8.1
  - @stone-js/filesystem@0.8.1
  - @stone-js/node-cli-adapter@0.8.1
  - @stone-js/router@0.8.1
  - @stone-js/use-react@0.8.1
  - @stone-js/pipeline@0.8.1
  - @stone-js/config@0.8.1

All notable changes to the "Stone.js CLI" extension will be documented in this file.

## Unreleased

## [0.1.3](https://github.com/stone-foundation/stone-js-cli/compare/v0.1.2...v0.1.3) (2026-06-13)

### Miscellaneous Chores

- update Stone core dep ([d19c1f4](https://github.com/stone-foundation/stone-js-cli/commit/d19c1f42a26148dc0bf8fe3b17c8569609f4bbd2))
- update Stone core dep ([#28](https://github.com/stone-foundation/stone-js-cli/issues/28)) ([8a58296](https://github.com/stone-foundation/stone-js-cli/commit/8a5829609e8e686014bc905f99674e7c04274ce7))

## [0.1.2](https://github.com/stone-foundation/stone-js-cli/compare/v0.1.1...v0.1.2) (2025-06-28)

### Bug Fixes

- change domain name to stonejs.dev ([#11](https://github.com/stone-foundation/stone-js-cli/issues/11)) ([dce0000](https://github.com/stone-foundation/stone-js-cli/commit/dce0000152d9346b004b0468edd8a21311cdd813))

## [0.1.1](https://github.com/stone-foundation/stone-js-cli/compare/v0.1.0...v0.1.1) (2025-06-16)

### Bug Fixes

- skip vite virtual module on removing unused modules ([#8](https://github.com/stone-foundation/stone-js-cli/issues/8)) ([bb2fb9a](https://github.com/stone-foundation/stone-js-cli/commit/bb2fb9aa1087ec500c9fde28ff57110c8ed48467))

## 0.1.0 (2025-06-14)

### Features

- initial commit with CLI integration to build any Stone.js app ([d883217](https://github.com/stone-foundation/stone-js-cli/commit/d883217a34566f4a9acb464aed221a159a6d7dc1))

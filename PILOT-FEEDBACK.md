# What the pilot found, and what became of it

Noowow is the first real application built on Stone.js, and the first one to run its modules together for months. It kept a register of everything it hit: 74 numbered entries (SJ-1 to SJ-75, the numbering skips SJ-15), each reproduced and measured on its own code before it was reported. This page is the answer to that register, written before the 0.9.0 freeze, one line per entry.

It covers what touches the Stone.js API and nothing else. The pilot's own application is not described here.

Every entry ends in one of five verdicts:

- **Integrated**: the change is in the code, with the pull request or the commit that carries it. A `#` followed by a number is a pull request or an issue of this repository. A bare eight-character hash is a commit of the history.
- **Refused**: it will not be done, with the reason.
- **Deferred after 1.0**: it is wanted, it is additive, and nothing about 0.9.0 or 1.0 depends on it. The reason says why it can wait.
- **Not reproducible**: the claim did not hold when it was measured. The measure is given, and where a missing explanation was the real defect, what was written instead.
- **Decision pending**: the maintainer has not ruled yet. These lines are the ones to read before a freeze: whatever is decided is written here the same day. At 0.9.0 no entry carries it.

What 0.9.0 changed for existing applications is in [`MIGRATION-0.9.md`](./MIGRATION-0.9.md). What is promised from now on is in [`STABILITY.md`](./STABILITY.md).

## The register

### SJ-1 to SJ-22: the first report, against 0.8.8

| Entry | Subject | Verdict |
|---|---|---|
| SJ-1 | The `full-service-declarative` starter registered an HTTP middleware as a blueprint middleware, which broke every response | Integrated: #154 (issue #134) |
| SJ-2 | Method decorators: the legacy wrapper holds but asks for Babel everywhere | Integrated: #162 (issue #145). The toolchain contract is written down (decorators are 2023-11 everywhere, `stone test` pins it), and the `SetupError` for a wrong toolchain names the way out (#267). The legacy signatures are kept on purpose and are not up for change (issue #266) |
| SJ-3 | Starters mocked decorators that no longer needed it | Integrated: #162, and #191 (the starters test the application instead of mocking the framework) |
| SJ-4 | The validation README example did not validate what it claimed; the parsed value was thrown away | Integrated: #173 (issue #137). A bare schema validates the body, a map covers several sources, sources are read whole, the parsed value is what the handler gets, the status is configurable |
| SJ-5 | `@stone-js/env`: process-wide cache with no invalidation | Not reproducible for two of three claims, integrated for the third: `clearCache()` has always been exported and tested, and config sources read `process.env` directly so the cache never touches live configuration. What was missing, a statement of the caching rule, is the new Caching section of the README (#161, issue #144) |
| SJ-6 | `@stone-js/testing`: module discovery, `.env.test`, substituting a binding, `response.json()` | Integrated: #184 (issue #139). The follow-ups SJ-26, SJ-27 and SJ-74 are below |
| SJ-7 | `IErrorHandler.handle` typed more strictly than the framework uses it | Integrated: #160 (issue #143) |
| SJ-8 | Body parsing is opt-in per adapter and forgetting it is silent | Integrated: #157 (issue #138) |
| SJ-9 | `stone build --platform=<id>`, bundle one adapter instead of all | Deferred after 1.0 (issue #151, open). The measure moved the target: three extra cloud adapters weigh 90 KB, while the command-line adapter weighs 500 KB (20% of a serverless bundle). A first slice, #177, was closed without merging. A `--platform` flag is a new option and changes no existing contract, so it can ship in any 1.x |
| SJ-10 | A `js-yaml` warning on every build | Integrated: #163 (issue #146) |
| SJ-11 | No priority between `@Configuration` classes | Integrated: #159 (issue #141): `@Configuration({ priority })` |
| SJ-12 | `defineI18n()` cannot be passed to `blueprint.set()`; the `define*` fragments have inconsistent shapes | Integrated by removal: #165 (issue #142). The unwrapped fragments (`defineI18n`, `defineCache`, `defineQueue`, `defineRealtime`, `defineEventBus`, `defineKeyRouting`) are gone. A module is enabled by its decorator or by its blueprint, and by nothing else |
| SJ-13 | Route middleware ran before the group's | Integrated: #158 (issue #140). SJ-25 is the same finding reported a second time |
| SJ-14 | A shared list-request protocol (cursor, sort, declared filters) | Refused (issue #152, closed as not planned). A cursor, a bounded `limit`, an enumerated `sort` and a finite set of declared filters are an application's validation schema, and the schema is the tool for it. A generic filter grammar would become public API that every adapter and every client has to honour for the life of 1.x. The recipe, a `listQuery` schema shared by routes and read through `event.getMetadataValue('validatedQuery')`, is on the Validation page of the documentation. The threshold to reopen is the one the discussion set: three applications writing the same schema |
| SJ-15 | No entry of its own. The pilot's later table groups it with SJ-18 and SJ-20 (OpenAPI derived and served) | See SJ-18 and SJ-20 |
| SJ-16 | `@stone-js/store`, a universal store, agnostic of the view engine, with SSR hydration | Integrated: #178 (issue #150), and #238 (a store declared as a class). It ships as `@stone-js/store` |
| SJ-17 | Batch mode for the Lambda adapters (SQS, Kinesis lots through the kernel), and deferred responses in the future client | Deferred after 1.0 (issue #153, open). Both halves are additive: an option on an adapter, and a client module. Neither changes a contract that exists. The deferred-response half waits on the queue and realtime modules settling in the 1.x line |
| SJ-18 | The OpenAPI contract should derive from the router, not be rewritten by hand | Integrated: #174 (issue #148), then #202 (resources stand alone, a contract is derived from every declaration) |
| SJ-19 | `resolveUser` must be able to be asynchronous | Integrated: #155 (issue #135). The event is also passed as the second argument (8a8bbf42) |
| SJ-20 | Serving the OpenAPI contract should be provided | Integrated: #164 (issue #149): `openApiBlueprint` serves `/openapi.json` and `/docs` |
| SJ-21 | `resources` and `validation`: two registries, one introspection mechanism | Integrated: #173 and #175 (issue #147). A route declares `validation`, `resource`, `auth` and `authz`, each module reads its own part, and the router carries them without interpreting them |
| SJ-22 | Published `.d.ts` files used extensionless relative imports, so half the API was invisible under `nodenext` | Integrated: #156 (issue #136). CI now fails on it (`check:dts`, #261) |

### SJ-23 to SJ-49: the 0.8.9 to 0.8.15 sessions

| Entry | Subject | Verdict |
|---|---|---|
| SJ-23 | The head of a page: attributes of `<html>` were appended instead of replaced, a title was lost when the template had no `<title>`, and a tag in a comment was rewritten | Integrated for attributes and comments: attributes merge by name, in one module shared by the server and the browser (b11fac0d). Deferred after 1.0 for the title: inserting a `<title>` when the template has none is additive, and the template the CLI generates always has one |
| SJ-24 | `I18n.t` is a class method, so `const { t } = i18n` breaks | Integrated: ca09000a. The methods of `I18nManager` keep working when taken out of the service |
| SJ-25 | Route middleware before group middleware | Integrated: #158 (same as SJ-13) |
| SJ-26 | `createTestApp()` discovery crashed under Vitest without `server.deps.inline` | Integrated: #215 (0.8.12): `stone test` runs the framework inside the runner's module graph, so discovery goes through the transform. #212 fixed the same discovery for an installed project |
| SJ-27 | `bindings` could not replace a service registered by alias | Integrated: 9d8500b4 (#377), and #425 in the container: a binding written through an alias replaces what the alias names |
| SJ-28 | `AuthenticateMiddleware` never read the `Authorization` header of an HTTP event | Integrated: #209 |
| SJ-29 | OpenAPI derivation read the path of the event, not the route pattern, so grouped routes collapsed | Integrated: #209 |
| SJ-30 | The API explorer fetched `specPath` without the router prefix | Integrated: #225 (0.8.14). The explorer asks the router for the URL of the spec route |
| SJ-31 | Schema conversion handled Zod v3 only, so a Zod v4 schema became `{}` | Integrated: #209, and 805a7aa7 (a Zod schema is read through `safeParse` so its issues keep their code) |
| SJ-32 | No way to register a shared schema (`components.schemas`) in derived mode | Deferred after 1.0. `OpenApiGenerator.addSchema` exists for an application that builds the document itself. A `schemas` key under `stone.openapi` is additive |
| SJ-33 | `resources`: no envelope hook, no principal in the context | Integrated: 0.8.10 (#199, #202) and 0.8.12 (#216, an application names its own envelope) |
| SJ-34 | "Per-request" store means `bindingIf`, so one instance per `make()`; the kernel does not clone the container per event | Not reproducible on the server: the kernel, the container and the providers are built for each event (`defaultKernelResolver` in `@stone-js/core` runs per event), so what a container holds once is held once per event. The store README states it (#178) |
| SJ-35 | The `ValidationSchema` decorator was invisible to TypeScript behind a barrel | Integrated: 0.8.10 (the interface is `NativeSchema`). The build also refuses a name that is both a value and a type, so the shape cannot come back (see `api/README.md`) |
| SJ-36 | `resource:` incompatible with `@JsonHttpResponse` and any response decorator | Integrated: 0.8.10 (#199). The middleware shapes the `content` of a wrapped response |
| SJ-37 | Documentation that did not match the code: an `authenticate(event)` that did not exist, `abortEarly` and `abilities` options that did not exist, two classes named `AuthorizationError`, auth tests that stubbed the thing they should have exercised | Integrated: the documentation and docblocks were corrected (checked on this branch: `abortEarly` and `authenticate(event)` appear nowhere in the docs or READMEs), the auth error became `InsufficientScopeError` in 0.8.10, and the auth tests moved to real events with #209 |
| SJ-38 | A container-resolved `@ApiResource` crashed on `checker` | Integrated: #209 |
| SJ-39 | `@Middleware` could not declare a router middleware | Integrated: #209 (`layer: 'app' \| 'kernel' \| 'router'`) |
| SJ-40 | An explicit `contract:` overwrote the derived responses | Integrated: #209 (merged by status) and #215 (a documented endpoint keeps its payload) |
| SJ-41 | OpenAPI derivation converted requests in the output dialect, and a `.transform()` brought the whole document down | Integrated: #215. Requests use the input dialect, and a schema that cannot be described is isolated instead of failing the document |
| SJ-42 | i18n auto-discovery did not survive a serverless bundle | Not reproducible: the catalogues reach the bundle, and the pilot traced the failure to its own build. Closed on the pilot's side in 0.8.13 |
| SJ-43 | The generics of `ResourceContext` could not be overridden (`strictFunctionTypes`) | Integrated: #220 (a resource can type who is asking) |
| SJ-44 | `IPolicy.authorize` was a function-typed property, with the same contravariance trap as SJ-43 | Integrated: #225 (0.8.14), swept through every contract of the same shape |
| SJ-45 | A route's `authz` overwrote the group's, so authorization was never additive | Integrated: #241 (a group's policy holds for every child, and authz composes), then bb162584 (a route cannot relax the requirement of the group it is in) |
| SJ-46 | A bare class in `middleware` type-checked and failed at the first request | Integrated: #265 (a class handed over without a marker is a class) |
| SJ-47 | `makeIncomingHttpEvent` moved to the `@stone-js/testing/http` subpath without a note | Refused as a change, integrated as a rule: the subpath is deliberate (an agnostic application has no use for the HTTP factory). Every subpath of `exports` is now a promised, tracked surface of its own in `api/`, and a move between entry points is a visible line in a pull request (`STABILITY.md`) |
| SJ-48 | `router.generate()` returned `/v1/openapi.json/` with a trailing slash | Integrated: #240 (a generated URL is canonical) |
| SJ-49 | The health probe was served under the version prefix | Integrated: #240. The probe and the version endpoint escape the router prefix, and the declared path is served exactly as declared |

### SJ-50 to SJ-75: the 0.8.16 to 0.8.19 sessions, and the mobile and tooling reports

| Entry | Subject | Verdict |
|---|---|---|
| SJ-50 | `by: '<field>'` answered 500 in a routed application (the event is not bound yet) | Integrated: #243. A subject read can no longer throw |
| SJ-51 | `by: 'user'` ran before authentication, so the rule fell back to the address bucket, silently | Integrated: #243, and #256 (a subject that stringifies to `[object Object]` is not a subject). `by` is now required on every rule, so nothing falls back to an address by accident (a break, see `MIGRATION-0.9.md`) |
| SJ-52 | The provider rebuilt the manager for each container, so a custom limiter registered in `boot()` did not survive the first request | Integrated: #243 and 92b817cc (a limiter factory receives the container it is built in) |
| SJ-53 | `@Telemetry({ serviceName })` was lost silently | Not reproducible: a test (`stone-js-telemetry/tests/decorators/Telemetry.spec.ts`) shows `@Telemetry({ serviceName })` reaching `stone.telemetry`. Reading `Symbol.metadata` directly shows nothing, which is probably what was measured: read the blueprint with `getBlueprint` |
| SJ-54 | The S3 driver loaded its SDK with a dynamic import; accept an already-built client | Integrated: aa2b8e3e (issue #264): `client` option, as the Redis limiter has |
| SJ-55 | `@stone-js/env` has nothing to read under Metro (React Native) | Deferred after 1.0. The read already goes through a dynamic lookup, and the seam the pilot needs (an application-provided source) is additive. Nothing in the 0.9 surface blocks it |
| SJ-56 | Nothing to report on the React Native chain of 0.8.18 | A positive report. Recorded, no action |
| SJ-57 | `StoneNativeApp` needs a `StoneContext` that nothing provides at the root | Integrated: #270 (00f45f81) |
| SJ-58 | The default `linkingResolver` enumerated all of `react-native` and crashed at boot | Integrated: #270 |
| SJ-59 | A deep link carrying the application's scheme did not reach the route it names | Integrated: #270 |
| SJ-60 | `@stone-js/use-react-native/navigation` had no types (a missing path in `exports`) | Integrated: #270, and 4e32a48e (a test that the `/navigation` subpath reaches the stack the build published). Every `exports` target is now checked in CI (`check:exports`) |
| SJ-61 | `@stone-js/use-react-core` declared `@stone-js/http-core` as a peer | Not reproducible at 0.8.20: `http-core` is an optional peer of `use-react-core` (`peerDependenciesMeta`) |
| SJ-62 | `useScreens()` lost the launch screen and the application stayed on its fallback (Android) | Integrated: db24f322. The hook reads the stack again once it has subscribed |
| SJ-63 | The router's navigator captured a navigation source that the configuration replaced afterwards | Not reproducible: the configuration runs before the adapter middleware, so the source a `@Configuration` sets is the one the router uses. A test pins the order (cf63eadb) |
| SJ-64 | `StoneNativeStack` declared the screens and never navigated to them | Integrated: 6174ca37. The stack navigates to the screen Stone pushed |
| SJ-65 | `useNavigate(..., 'reset')` empties the stack before resolving the route, so each tab shows a fallback screen for a moment | Deferred after 1.0. Today a reset is "empty, then navigate", and the docblock of `useNavigate` says so. An atomic reset needs a new option on the router's navigation call. That option is additive, nothing breaks while it waits, and the behaviour it would replace is documented, so it is not a freeze matter. The idea is recorded for after 1.0 |
| SJ-66 | `stone dev` of a React application wrote a `server.mjs` that imported `runDevServer` from the wrong package | Integrated: #271 (bcd40464). `stone dev` runs the whole application |
| SJ-67 | The auto-discovered `@stone-js/mcp-dev` plugin entered the browser bundle and crashed at boot | Integrated: f776e8e3. The cause was the module graph, as the first attempt had found: `stone dev` joins a generated module that imports the package to every entry, the one a browser loads included. The package now has a `browser` export condition that resolves to an inert stand-in (the pattern the other Node-only modules follow), and it is on the default list of `stone.builder.browser.excludedModules`, so the browser build removes the import altogether. A bundle test, and a real `stone dev` of a browser project, show no Node builtin in the client entry |
| SJ-68 | `.set(i18nBlueprint)` from a `@Configuration` did not register the i18n provider in the browser | Not reproducible as described: `blueprint.set(i18nBlueprint)` from a `defineConfig`, and the blueprint passed to the application, both work in a real SPA (the translations render). The real trap was `blueprint.set('stone.i18n', {...})`, which replaces the bucket and drops the `locales` and `loaders` the CLI generates. The i18n README now says so |
| SJ-69 | A middleware alias that has the name of a container binding resolved to itself (circular dependency) | Integrated: a10132a4. An alias that would hide an existing binding is refused when it is registered, with a `ContainerError` |
| SJ-70 | `default: true` on an adapter wins even inside Lambda | Refused, by design. An explicit `default: true` wins over every detection of the runtime: a rule that depends on where the code runs cannot be read from the code, and "the explicit wins" is the one rule that can. What changed is that the choice is no longer silent: with several adapters registered and the log level at `info`, the start writes one line that names the adapter and the rule that kept it (9db4d2c1). The adapters page, the superposition page and the README of the Node HTTP adapter now say that `default: true` chooses the adapter everywhere, and that different environments take their default from the configuration of the environment |
| SJ-71 | Server rendering did not fill the `<!--env-js-->` marker, so the browser started without its configuration | Integrated: #274 (c142c6e5) |
| SJ-72 | `@stone-js/openapi` cannot not serve the document, and neither route has a guard | Integrated: 4addc0eb. `stone.openapi.route` takes a path, or `{ json, docs }`, each a path, `false` or a path with the route options (`auth`, `authz`, `rateLimit`, `middleware`). `route: { json: false }` hides the document and `route: { docs: false }` the explorer. The document stays public unless told otherwise, and the docs say so |
| SJ-73 | The contract routes are declared after every `@Configuration`, and the asymmetry is silent | Deferred after 1.0. It is a documentation and discoverability point more than a defect: `stone.openapi.route` works from a `@Configuration` like the rest of the bucket, and the route options now exist (SJ-72). What stays open is saying so where an application declares its routes |
| SJ-74 | `createTestApp()` builds the blueprint once per process and reuses it silently (the second application reads the first one's environment) | Integrated: ad90a0a7. Two applications booted in one process each read their own environment |
| SJ-75 | `stone dev` served `environments.js` nowhere a page asks for it, and the CLI plugin threw instead of answering 404 | Integrated: 70d5edba. `stone dev` serves the environment script, answers an unknown script, and sees new pages |

## What is still open

One entry is not closed, on purpose: the title half of SJ-23 (inserting a `<title>` when the template has none), deferred after 1.0 because it is additive and the template the CLI generates always has one. Every other entry has its verdict.

The four that waited for a ruling before the freeze are settled. SJ-67 (the `mcp-dev` browser stub) and SJ-72 (the OpenAPI document and its guards) are integrated. SJ-70 (an explicit `default: true` against the runtime) is refused by design and documented. SJ-65 (an atomic `reset`) is deferred after 1.0, because it is an additive option and nothing breaks while it waits.

## How to report something new

Open an issue with the version, a command that reproduces it, and what you measured. The entries above were all written that way, and that is why most of them could be answered with a pull request instead of a discussion. A claim that does not hold is answered with the measure, as SJ-5, SJ-34, SJ-53, SJ-61, SJ-63 and SJ-68 were: the answer is the useful part, and it stays here.

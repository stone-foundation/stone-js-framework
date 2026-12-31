---
"@stone-js/core": patch
"@stone-js/router": patch
"@stone-js/filesystem": patch
"@stone-js/service-container": patch
"@stone-js/pipeline": patch
"@stone-js/notifications": patch
---

fix(core): a status code of 0, live configurations, hooks that fired twice, and four smaller defects of the core, the router, the filesystem and the container

Each defect below was reproduced with a failing test first, on a real kernel or a real application, and the test passes with the fix.

**A response with `statusCode: 0` was wrapped as content (`@stone-js/core`).** The kernel decided whether a handler returned a response by testing `statusCode` for emptiness, and `0` counts as empty. A platform that uses `0` for a successful response (a command line adapter, an exit code) got `{ content: { statusCode: 0, ... } }` back. A `0` is now a status code like any other.

**A live configuration changed the Blueprint of every later event (`@stone-js/core`).** `@Configuration({ live: true })` and `defineConfig(fn, { live: true })` ran against the Blueprint the process shares, so what one event wrote was seen by all the following events of the same process (an adapter that serves several events keeps one Blueprint). The kernel now gives each event its own copy of the Blueprint, taken only when the application declares a live configuration, and the live configurations write to that copy. The process Blueprint is no longer touched. The Blueprint is not frozen and no key changed. Note that `stone.kernel.middleware` and `stone.kernel.lifecycleHooks` are read when the kernel is built, so a live configuration that edits them never applied to the current event and, by accident, applied from the second event onwards, adding its entries again each time. That accident is gone.

**Response and error hooks fired twice (`@stone-js/core`).** `onPreparingResponse` and `onExecutingErrorHandler` ran a second time when the response of a handler went through the response resolver twice, or when an error handler failed and its error was routed again. A response and an error are now announced to the lifecycle hooks once per event, whatever the number of times they travel through the kernel.

**An error handler that names no error was silently inert (`@stone-js/core`).** `@ErrorHandler()` without `error`, `defineErrorHandler(handler)` and their adapter counterparts registered a handler that never matched anything. The startup now stops with a `SetupError` that names the handler and says what is missing.

**A factory service ignored `singleton: false`, and a failing listener was logged as `[object Object]` (`@stone-js/core`).** A service declared as a factory was always bound as a singleton. It now honours `singleton: false` like a class does. A listener or a subscriber that throws is now logged with its name instead of `[object Object]`.

**The static text of a route was a regular expression (`@stone-js/router`).** A dot, a plus, a parenthesis or any other character that has a meaning in a regular expression, written in a path (`/file.json`, `/c++`, `/v1.0/users`) or in a domain, was interpreted as one: `/file.json` also answered `/fileXjson`, and `/c++` could not even be compiled. The static text of a path segment, the text before a parameter and the domain are now matched as text. Construction and matching cost the same within measurement noise.

**A disk deleted its own root (`@stone-js/filesystem`).** `delete('.')`, `delete('')`, `delete('./')` or `delete('docs/..')` resolved to the root of the disk and removed it. A disk now refuses with a `FilesystemError`.

**An alias replaced a binding silently (`@stone-js/service-container`).** `container.alias(key, 'name')` with a name that already identified another binding, or was the alias of another key, replaced it without a word, so one service answered for another. It now throws a `ContainerError` of type `alias_conflict` (`ContainerError.ALIAS_CONFLICT_TYPE`). Aliasing the same key to the same name again is still allowed, and a request is validated as a whole, so a conflict leaves no alias half registered.

**A notice declared twice was subscribed twice (`@stone-js/notifications`).** It relied on the silent override above. A notice named twice is now subscribed once.

**README examples that did not run (`@stone-js/pipeline`, `@stone-js/service-container`).** `.through([f1, f2])`, `.pipe(v => v + 1)` with a pipe that does not call `next`, `new Container()`, `make('Logger')` after `autoBinding(Logger)` and `resolve('Logger', true)` failed or answered something else than the page said. The READMEs now show what the code does (the pipes are separate arguments, a lower priority number runs first and the default is 10, `Container.create()`, the key of an implicit binding is the class), and a spec runs the examples as written. The comment of `buildSortedPipes` that described the opposite order is corrected. No behavior of the pipeline changed.

An application that declared a live configuration, relied on a character such as `.` or `+` acting as a pattern in a route, aliased one name to two services, or registered an error handler without `error` should read the matching paragraph. No exported name changed; `ContainerError.ALIAS_CONFLICT_TYPE` is a new static constant.

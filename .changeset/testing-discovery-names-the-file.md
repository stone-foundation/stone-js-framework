---
"@stone-js/testing": patch
---

fix(testing): when an application file cannot be loaded, the error names the file and the way out

`createTestApp()` discovers the application by importing its files at run time. When `@stone-js/testing` is installed in `node_modules`, Vitest leaves it as an external dependency, so that `import()` is Node's own and the files are never transformed. Node cannot parse a TypeScript, JSX or decorated file, and answers `SyntaxError: Invalid or unexpected token`: no file, no stack, no hint. A project installed from the registry met it on its first test, in 34 ms, with nothing to search for. The cause is a missing `server.deps.inline` entry, which `stone test` sets and which a workspace link gets for free, so it never showed inside this repository.

A `SyntaxError` raised while importing an application file now becomes an error that names the file, repeats Node's message, says why it happens (the package is loaded as an external dependency, so the runner does not transform the files) and what to do: add `@stone-js/testing` to `test.server.deps.inline` in the Vitest config, or run `stone test`. The original error is kept as its `cause`, so nothing Node said is lost.

Only a `SyntaxError` is wrapped. A module that fails to load for its own reason (it throws, a dependency is missing) reaches the caller exactly as before. Nothing changes for a project that already inlines the package.

---
"@stone-js/testing": patch
"@stone-js/cli": patch
"@stone-js/core": patch
---

fix(testing): decorated classes work under plain vitest and `stone test` on Vite 6, 7 and 8

A test runner transpiles instead of building, so it has to be told to emit TC39 decorators (the form Stone.js reads through `Symbol.metadata`). Until now that was an `esbuild` option, which Vite 6 and 7 honour. Vite 8 replaced esbuild with Oxc, which ignores that option and cannot emit this form at all, so every decorated class failed with the "legacy decorator" error, under `stone test` and under plain `vitest` alike.

- `@stone-js/testing/vitest` now exports `decoratorsPlugin()`, a Vite plugin that lowers the decorators of TypeScript files with esbuild before the bundler sees them. It is the same transformer and the same semantics Vite 6 and 7 used, so it works on every Vite version. `decoratorSemantics` stays for a project that is on Vite 6 or 7 and prefers the option. `@stone-js/testing` now depends on `esbuild`.
- `stone test` uses the plugin when the project has a version of `@stone-js/testing` that publishes it, and falls back to the `esbuild` option otherwise.
- The error a legacy-form decorator throws no longer tells you to run the suite with `stone test` (which is what had just failed). It names the cause and the two fixes: `decoratorsPlugin()` on any Vite, or the `esbuild` option on Vite 6 and 7. The class, method and field forms now share one message instead of two stale copies.

A project on Vite 8 should upgrade `@stone-js/testing` and `@stone-js/cli`; with plain `vitest`, add `plugins: [decoratorsPlugin()]` to the config.

The new tests transform a file that uses the framework's real `@Service` decorator, import the output and read its metadata, and load the generated `stone test` config in a real Node process.

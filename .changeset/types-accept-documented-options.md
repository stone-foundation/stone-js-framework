---
"@stone-js/core": patch
"@stone-js/cli": patch
"@stone-js/use-react": patch
---

fix(types): accept the options the documentation and the runtime already accept

Behaviour does not change. Four types refused something the runtime has always accepted, so an application written the way the documentation shows failed to compile under `tsc` while working when run. Each is widened on the input side, the side an application writes. Nothing an application reads changes shape, and code that compiles today compiles unchanged.

- **`defineConfig((blueprint) => blueprint.set(...))`** was rejected with TS2345 (`Type 'IBlueprint' is not assignable to type 'Promiseable<void>'`). The callback is called for its effect and what it returns is ignored, and `blueprint.set(...)` returns the blueprint, so the expression body is the shortest way to write it. `FunctionalConfiguration` now returns `Promiseable<unknown>`, which also covers `configure` and `afterConfigure` on a configuration class.
- **`logger.level: 'info'`** was rejected with TS2322, because the level was typed by the `LogLevel` enumeration only, while the runtime reads the string and `defineLogger`'s own documentation writes `level: 'debug'`. `LoggerConfig.level` and the `level` option of `defineLogger` now take the enumeration or its string values (`'info' | 'warn' | 'error' | 'debug' | 'trace'`). The enumeration is unchanged and a string that is not a level is still refused.
- **`defineStoneApp(options, [defineMiddleware(...)])`** was rejected, because the blueprints to merge were typed as full blueprints while `defineMiddleware`, `defineErrorHandler` and their siblings return partial ones. The parameter now takes partial blueprints, of which a full blueprint is a special case.
- **`builder.watcher.debounce`** (`@stone-js/cli`) and **`useReact.viewTransitions`** and **`useReact.scrollRestoration`** (`@stone-js/use-react`) are read at run time and were missing from `BuilderConfig` and `UseReactConfig`. They are now typed, as a number of milliseconds (default `120`) and two booleans (default `true`). The two React options are declared by `@stone-js/use-react`, the renderer that reads them, as an addition to the `UseReactConfig` interface of `@stone-js/use-react-core`.

The new tests compile small applications against the built declarations of each package, under `strict` and `exactOptionalPropertyTypes`, which is how a consumer sees them. Each of them fails under `tsc` on the previous sources, and each package now runs them with `test:types`, the way `@stone-js/authz` and `@stone-js/queue` do.

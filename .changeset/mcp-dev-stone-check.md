---
"@stone-js/mcp-dev": patch
---

feat(mcp-dev): `stone check` validates the Blueprint and the project without starting anything, and says what to do about each finding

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

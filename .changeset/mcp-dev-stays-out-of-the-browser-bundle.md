---
"@stone-js/mcp-dev": patch
"@stone-js/cli": patch
---

fix(mcp-dev): the development tool no longer enters the browser bundle (SJ-67)

`stone dev` joins a generated module, `plugins/mcp-dev-context.mjs`, to the modules of every entry the build writes, and that module imports `@stone-js/mcp-dev` to publish the running application's configuration. The entry a browser loads is one of those entries. The package is a Node tool (it reads and writes files, spawns processes and speaks MCP over a pipe) and had no `browser` export condition, so a bundler followed the import into all of it: the client entry of a React application loaded `node:path` and `node:fs`, and the application died before its first render with `(0, import_node_path.join) is not a function`. A production build of the same entry could not even be bundled, because the import reached `@stone-js/cli`, Vite and a native binary.

Two changes, one for each way the import can reach a page:

- `@stone-js/mcp-dev` has a `browser` export condition that resolves to `dist/browser.js`, an inert stand-in built from `src/browser`. It exports `publishAppContext`, the one name an application's own modules can reach, and it does nothing: no file is read or written, and nothing of the Node build is bundled. This is the same pattern as `@stone-js/node-http-adapter` and `@stone-js/node-cli-adapter`. The types are the same for both conditions, and the public surface (`api/mcp-dev.api.txt`) does not change.
- `@stone-js/mcp-dev` is added to the default list of `stone.builder.browser.excludedModules`, next to the server adapters. The browser build of `@stone-js/use-react` removes the import from the generated module before a bundler sees it, so a development tool is not in a page at all, not even as a stand-in. A list you write yourself is added to the default one, as before.

A real `stone dev` of a React and browser project that depends on `@stone-js/mcp-dev` now loads no Node builtin in its client entry. A bundle test resolves the package through its `exports` with the `browser` condition and fails if the bundle imports a Node builtin, the MCP SDK or the CLI.

---
"@stone-js/openapi": patch
---

fix(openapi): the generated types no longer stop a backend build

With an OpenAPI document at `.stone/openapi.json`, `stone build` of a backend application failed with `.stone/plugins/openapi-types.ts (1:7): Expected '{', got 'interface'`. The plugin wrote its types as a TypeScript module and also contributed that module to the application (`addModule`), so the generated entry imported it and the server bundle step, which only parses JavaScript, choked on the first `interface`. A React build did not notice, because Vite transforms TypeScript, which is why the plugin looked fine on a frontend.

The contribution gained nothing on any target: the file holds only declarations, types are erased before anything runs, so the entry had no export to take from it. The plugin now writes the file and leaves it at that. The application imports the types from its own code, as before (`import type { paths } from '../.stone/plugins/openapi-types'`), where the bundler or the type checker removes the import. The file keeps its name and its content.

A module another plugin contributes keeps working as it did: the i18n and mcp-dev plugins write JavaScript (`.mjs`), which is what the server bundle expects of a contributed module.

The new acceptance test runs the real `stone build` on a TypeScript application and on a JavaScript application with no `tsconfig.json`, both with a document present, then starts the `dist/server.mjs` it produced and calls it over HTTP; the TypeScript one also type-checks code that imports the generated types. It failed with the error above before the change and passes after.

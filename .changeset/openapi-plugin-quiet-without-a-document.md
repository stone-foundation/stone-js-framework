---
"@stone-js/openapi": patch
---

fix(openapi): the build plugin no longer warns on every command when there is no document to read

The plugin is auto-discovered whenever `@stone-js/openapi` is installed, and it generates frontend types from a document a build script leaves in the project. Most applications only serve their contract and have no such document, yet every `stone` command that prepares the application (`build`, `dev`, `preview`, `console`) printed `no OpenAPI document found at .stone/tmp/openapi.json`, which reads as an error. An absent document now means there is nothing to generate, and the plugin says nothing.

Two things in the old message were also wrong, and are fixed:

- The file the plugin reads has been `.stone/openapi.json` since plugin files moved out of `.stone/tmp` (the plugin context's `buildPath` is rooted at `.stone`), while the message and the documentation named `.stone/tmp/openapi.json`. A project that followed them was told the document was missing when it was there. The message and the documentation now name the file that is read. A document left in `.stone/tmp` is not read: every build sweeps that directory.
- Any failure was reported as "no document found". A file that exists but cannot be read, or is not valid JSON, is now reported with its path and its cause (`EISDIR`, `Unexpected end of JSON input`), and no types are generated. A document declared with the `source` option still fails the build when it cannot be read.

The new tests run the plugin through the CLI's own plugin context in a real project directory: no document, a document that parses, a corrupt one, an unreadable one, a declared file and a declared URL served by a local HTTP server.

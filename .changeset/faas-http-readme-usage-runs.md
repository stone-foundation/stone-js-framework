---
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
---

docs(alibaba-fc-http-adapter, azure-functions-http-adapter, gcp-cloud-functions-http-adapter, tencent-scf-http-adapter): the README entry snippets now run, and the GCP body statement says where the exact bytes are

The "Usage" section of the four READMEs ended with an entry snippet that could not run. It called `stoneApp.run()`, but `stoneApp` is a factory function, not an app: the app is built with `stoneApp({ modules: [Application] }).run()`, so a reader who copied the line got a `TypeError`. On Alibaba FC and Tencent SCF the entry also wrote `exports.handler = await ...` and `exports.main_handler = await ...`, which is invalid in both module systems: the packages are ES modules, so the entry is now `export const handler = await ...` (FC) and `export const main_handler = await ...` (SCF). Every entry snippet now carries the imports it needs, and says to pass `App` instead of `Application` with the imperative form.

The GCP "Request bodies" paragraph said the raw payload stays available on the event metadata. That holds for the text of a JSON, form or text body, but `event.metadata.rawBody` is the payload decoded as UTF-8, so for a binary body it is not the bytes the client sent. The paragraph now says what `event.body` is for each kind of body, and that the exact bytes of a binary body are on `event.body` and on `event.source.rawEvent.rawBody`.

Nothing in the code changes. Each Usage snippet is now run by a test that reads it from the README of its package, compiles it the way the build does and executes it on the real adapter, router and kernel, so the README and the test cannot drift apart. `@stone-js/router` becomes a development dependency of the four packages for that purpose.

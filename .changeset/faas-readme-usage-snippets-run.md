---
"@stone-js/azure-functions-adapter": patch
"@stone-js/gcp-cloud-functions-adapter": patch
"@stone-js/tencent-scf-adapter": patch
"@stone-js/alibaba-fc-adapter": patch
---

docs(azure-functions-adapter, gcp-cloud-functions-adapter, tencent-scf-adapter, alibaba-fc-adapter): the README "Usage" snippets now run, and the metadata statement says what is true

The "Usage" section of the four READMEs showed an application with no main event handler: a decorated class without a `handle` method, and `defineStoneApp({ name }, [blueprint])` without a handler function. Running either one throws `SetupError: No main event handler found`, so the first thing a reader copied did not start. Both forms now carry a handler (a `handle` method, a function), and the entry snippet builds the app the way the framework does, with `stoneApp({ modules: [Application] }).run()`, where it used to call `.run()` on `stoneApp` itself. On Tencent SCF and Alibaba FC the entry no longer writes `exports.x = await ...`, which is invalid in both module systems: the package is an ES module, so the entry is `export const main_handler = await ...` (SCF) or `export const handler = await ...` (FC).

The Introduction said the trigger payload "is exposed on the event metadata". That holds when the payload is an object: its properties are the metadata, and `event.get('order')` reads them. It does not hold when the payload is a string or a `Buffer`: the metadata stays `{}`. This is the usual case on Alibaba FC, which hands a Node.js event function its payload as a `Buffer`, and on Azure for a text message or a blob. The READMEs now say so, and where to read the payload instead: `event.source.rawEvent` (and `event.source.rawContext` for the invocation context). The GCP statement, which concerns a CloudEvent (always an object), was already true and is unchanged.

Nothing in the code changes. Each snippet is now exercised by a test that builds the application as the snippet builds it, on the real adapter and kernel with events shaped like the platform's own.

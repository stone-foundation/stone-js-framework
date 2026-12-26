---
"@stone-js/core": patch
---

fix(core): booting an application leaves the blueprint constants of its modules untouched

A module exports its blueprint as a constant (`nodeHttpAdapterBlueprint`, `fetchAdapterBlueprint`, `routerBlueprint`...) and an imperative application receives it by value: `defineStoneApp(options, [routerBlueprint, nodeHttpAdapterBlueprint])`. `StoneFactory` handed those objects to its blueprint store as they were, so every write made during the build went into the constant itself. Two writes were observed:

- Adding adapter middleware (`defineAdapterMiddleware`, `@AdapterMiddleware`, a platform adding its response middleware) appended to `adapters[0].middleware` of the adapter constant. One boot of the Fetch adapter turned its 2 middleware into 3, a second boot into 4.
- The Node HTTP adapter makes itself the default adapter by setting `default = true` on its entry of `stone.adapters`. That entry was the constant's own, so the constant stayed `default: true` for the rest of the process.

The constant being shared by the whole process, the damage was not confined to the application that booted. A second application in the same process, or a second boot of the same one, started from the rewritten constant and ran the adapter middleware of the applications booted before it.

`StoneFactory` now gives the store a copy of each module's blueprint (the plain objects and arrays are copied, functions and classes are kept as they are), including the blueprint a `@StoneApp` class carries. Every write that follows lands on the application's own copy, whoever makes it, so the adapters, the router and the third-party modules did not need to change. Nothing about the build changes for the application being booted: it sees the same configuration, in the same order and with the same priorities. An application built with `defineStoneApp` or `@StoneApp` behaves as before; what changes is that the constants it was built from are no longer rewritten.

The new test boots the same imperative application three times, and three different ones, with the real factory, blueprint build, kernel and a real adapter. It checks that every blueprint constant is deeply equal to a copy taken before the first boot, and that no application runs another one's adapter middleware.

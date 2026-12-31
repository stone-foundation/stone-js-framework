---
"@stone-js/config": patch
---

fix(config): a Config owns what it stores, so a run never writes into the blueprint it was built from

Booting the same decorated `Application` class twice in one process broke the first application: after the second `stoneApp().run()`, every request to the first one answered 500 `Duplicate route detected`. It was seen in a process that runs the same class once per adapter (`node_http`, then `node_ws`). The decorated class has to be the first module the factory receives, which is the order `stoneApp({ modules: [Application, ...] })` uses; `createTestApp()` on its own puts its adapter blueprint first and did not trigger it.

The cause was in `Config`, not in the router. `Config.set(object)` stored the first value it received under a key as that very object, so the blueprint a decorator writes on a class (its `Symbol.metadata`) became part of the running application's blueprint. The first write of the build into one of its nested objects (`blueprint.add('stone.router.definitions', ...)` from the route middleware) then went into the class itself. The class was no longer what its decorators wrote, and the next run started from the leftovers of the previous one: every route group twice. The blueprint a `defineStoneApp` call returns, and the blueprint constants a module exports, were rewritten the same way.

A `Config` now keeps its own copy of the plain objects and arrays it is given, whichever way they come in: `Config.create(items)`, `setItems`, `set` with a key or with an object, `setIf` and `add`. What the Config already holds is not copied again. Functions, classes, class instances and special objects (`Date`, `Map`, `Set`) are still stored as they are, so a service instance or a handler class keeps its identity. `deepMerge` also copies the objects of the arrays it concatenates, and `cloneValue` copies a cycle of plain objects as a cycle instead of recursing for ever.

Reading is unchanged (`get` still returns the stored value, without a copy). The copy is paid once when a value is stored: measured on a blueprint with 300 route groups, building it is about 0.5 ms slower per boot, which is not paid per request.

A value that was stored and then modified through the object it came from is no longer seen by the Config: write it through the Config instead.

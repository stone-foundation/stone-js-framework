---
"@stone-js/core": patch
"@stone-js/router": patch
---

refactor(core,router): the core knows two middleware layers, and a module declares its own

The core named the layers of every package (`'app' | 'kernel' | 'router'`) and mapped each to a blueprint key, so the core carried the vocabulary of the router, which it must not know. The core now declares `app` and `kernel` through the interface `MiddlewareLayers`, and a package that owns a pipeline adds its layer by declaration merging: the router declares `router`. The middleware of a layer other than `app` lives in `stone.<layer>.middleware`, which is where the router already kept it, so nothing changes at run time.

`MiddlewareOptions.layer` is typed `MiddlewareLayer`, the keys of `MiddlewareLayers`, so a layer nobody declared is a type error and not a middleware that silently never runs. The default layer is unchanged (`app`, read from `stone.middleware`).

### Breaking

- Before: `layer?: 'app' | 'kernel' | 'router'` in the types of `@stone-js/core`, so `@Middleware({ layer: 'router' })` compiled with the core alone. After: `layer?: MiddlewareLayer`; `'router'` compiles for a program that imports `@stone-js/router`, which declares it. A package with its own pipeline declares its layer with `declare module '@stone-js/core' { interface MiddlewareLayers { mine: 'stone.mine.middleware' } }`.

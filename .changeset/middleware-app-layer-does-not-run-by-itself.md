---
"@stone-js/core": patch
---

docs(core): say what `@Middleware()` does without `global: true`

The documentation of `MiddlewareOptions.layer` said that the default layer, `app`, runs "for every event". It does not. A `@Middleware()` class is declared and bound in the container, under its class and its aliases, so a route or a group can name it in its `middleware` option. Nothing executes it until a route attaches it. A middleware that must run for every event is declared with `global: true` (or `layer: 'kernel'`).

Only the comment changes. The behaviour is the one that has always been there and is intended: the decorator says "this class is a middleware", and the developer decides where to use it.

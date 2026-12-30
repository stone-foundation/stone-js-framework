---
"@stone-js/cli": patch
---

fix(cli): `stone build` evaluates a lazily imported package before the application boots

The server artefact is one file, so a lazy `import('ws')` is inlined. Rollup places the inlined code after the entry, and the generated `server.mjs` awaits the application at the top level (`await stoneApp(...).run()`). An adapter or a driver that loads its package while the application boots (`ws` for `@stone-js/node-ws-adapter`, `ioredis` for the Redis drivers) therefore imported a module that had not been evaluated yet, and the application died with `TypeError: WebSocketServer is not a constructor` or `IORedis is not a constructor`. The only way out was to list the package in `rollup.bundle.external`.

A literal `import('package')` that the bundle contains now also makes that package a static dependency of the module that wrote it, so it is evaluated first. Nothing runs earlier than before in practice, since the inlined code always ran at startup, just too late. A package left external (listed in `external`, an optional peer the project did not install, a Node built-in), a relative import and a computed specifier are untouched.

The `external: ['ws', 'ioredis']` workaround is no longer needed. A project that keeps it still works.

The new tests bundle a real fixture with the CLI's own bundle configuration (a CommonJS package with an ESM facade, loaded lazily by a package that is marked side-effect free, as `ws` and the `@stone-js/*` packages are) and run the result with Node. Built the same way, an application that boots a `ws` server now completes a WebSocket handshake. The bundle of an application that has no lazy package is byte-identical to the one it had before.

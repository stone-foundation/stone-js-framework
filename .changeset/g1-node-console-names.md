---
"@stone-js/node-cli-adapter": patch
---

refactor(node-cli-adapter): the console adapter is `NodeConsole*` everywhere, not half `NodeCli*`

The package already carried `NODE_CONSOLE_PLATFORM`, `NodeConsoleAdapterAdapterConfig` and the `@NodeConsole` decorator, next to ten identifiers that still said `NodeCli`. One adapter now has one name.

`NodeConsoleAdapterError.name` is the key an adapter error handler is registered under (`stone.adapter.errorHandlers.<name>`), so the rename changes that key too. The README says so, and a test registers a handler under the new key.

### Breaking

- Before: `NodeCliAdapter`. After: `NodeConsoleAdapter`.
- Before: `NodeCliAdapterError`, whose `name` was `'NodeCliAdapterError'`. After: `NodeConsoleAdapterError`, whose `name` is `'NodeConsoleAdapterError'`. An error handler registered under the old key (`errorHandlers: { NodeCliAdapterError: ... }`) must use the new one.
- Before: `NodeCliErrorHandler`, `NodeCliErrorHandlerOptions`. After: `NodeConsoleErrorHandler`, `NodeConsoleErrorHandlerOptions`.
- Before: `NodeCliAdapterContext`, `NodeCliEvent`, `NodeCliExecutionContext`, `NodeCliAdapterResponseBuilder`. After: `NodeConsoleAdapterContext`, `NodeConsoleEvent`, `NodeConsoleExecutionContext`, `NodeConsoleAdapterResponseBuilder`.
- Before: `nodeCliAdapterResolver`, `SetNodeCliResponseResolverMiddleware`. After: `nodeConsoleAdapterResolver`, `SetNodeConsoleResponseResolverMiddleware`.

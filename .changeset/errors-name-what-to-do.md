---
"@stone-js/core": patch
"@stone-js/router": patch
---

feat(core,router): the errors that stop an application at start carry a stable `code` and a pointer to the documentation

A mistake that stops an application at start was an error message and nothing a program could rely on: a person read it, and a tool (an assistant, a CI log parser, `stone check`) had to match on the wording. Seven errors now carry a `code`, and a `metadata` with `docs` (the documentation page that explains it) and `where` (the blueprint key, the route or the decorated member it is about). `RuntimeError` already had both fields, so no public name changes.

| Code | Raised when |
| --- | --- |
| `STONE_NO_ADAPTER_RESOLVER` | the application registers no adapter, or several and none is the default |
| `STONE_NO_ADAPTER` | the adapter that was selected resolves to nothing |
| `STONE_NO_EVENT_HANDLER` | no main event handler is declared |
| `STONE_LEGACY_DECORATORS` | a decorator is called in the legacy form (a transformer set to emit it) |
| `STONE_ROUTER_DUPLICATE_ROUTE` | two routes share a method, a path, a domain and a protocol |
| `STONE_ROUTER_NO_HANDLER` | a route declares neither an action nor a `redirect` |
| `STONE_ROUTER_INVALID_METHOD` | a route answers a verb that HTTP does not have |

The messages say what to do as well as what is wrong. "No adapter resolver provided" now adds that it is missing when the application registers no adapter or registers several and marks none as the default, and "No main event handler found" names the two ways to declare one. The kernel stays agnostic: these messages name the adapter, the handler and the decorator, never a platform. The duplicate-route error also lists the two declaring handlers in `metadata.declaredBy`.

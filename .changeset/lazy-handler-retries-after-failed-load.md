---
"@stone-js/router": patch
---

fix(router): a lazy component handler whose load failed is loaded again, not left half resolved

A lazy component handler (`lazy: true`, with a loader in `module`) is resolved by `ComponentDispatcher.resolveHandlerModule`, which `getName` calls (route introspection, `stone route:list`). It wrote `handler.lazy = false` **before** it awaited the load, on a handler object that is shared by the route. When the load rejected (a page file gone after a deploy, a dropped network), the route was left with `lazy: false` and the loader function still standing in for the module. The next call did not load anything, took the loader for a callable and answered `"callable"`, and the route could not recover until the process restarted. The same early write also made a second caller that arrived while the first load was still running take the loader for the module.

The handler now says `lazy: false` only once its module really is the loaded one, and the two change together in one step after the load succeeds. A load that fails leaves the handler lazy, with its loader, so the next call loads it again; two callers that ask while the page is loading both get the real name. The wrong name showed in route introspection (`Route.toJSON`, which `stone route:list` uses), the only caller of `getName`; the renderer resolves a lazy component on its own (`use-react-core`) and does not go through this method. What changes is the name that introspection reports after a failed load, which was a wrong one until restart.

The new tests drive the real dispatcher with a loader that fails once, twice, and never, and with two callers in flight: after a failure the handler is still lazy with its loader, the next call loads the page and names it, and a page that loads is loaded once.

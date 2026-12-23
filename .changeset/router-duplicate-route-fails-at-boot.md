---
"@stone-js/router": patch
---

fix(router): a duplicate route stops the application at start instead of failing every request

Two handlers that declare the same method and path (for example two controllers with `@Get('/tasks')`) were not noticed when the application started. The router builds its routes the first time a request needs it, and the container that holds it is rebuilt for each event, so the clash threw `Duplicate route detected` on every request: `GET /health` answered 500 as well as `GET /tasks`, and nothing at start said why.

The routes are now built once as soon as the blueprint is prepared, which is the first point where every module and every middleware that adds a route has run (the OpenAPI, telemetry and MCP routes are included). A clash makes the application refuse to start, and the error names the method, the path and both declaring handlers:

```
Duplicate route detected for GET /tasks: it is declared by TasksController@list and ArchiveController@index.
```

`createTestApp()` rejects with it, and a Node server exits before it listens. What counts as a duplicate is unchanged, only when it is found.

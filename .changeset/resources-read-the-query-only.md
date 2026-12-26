---
"@stone-js/resources": patch
---

fix(resources): a response is shaped by the query string, not by the body

A caller asks for a shape with `?fields=`, `?include=` and `?view=`. The resource middleware read those three parameters with `event.get()`, which looks in the route parameters first, then the body, and only then the query. So a body field that happened to share one of those names took the place of the caller's request: a `PUT /items/1` carrying `{ "fields": { "name": "Chant" } }` was answered `{}` with a 200, because the response was narrowed to the one field name that object turns into. A body field named `view` or `include` was read the same way.

It was a defect of correctness, not of exposure: shaping a response can only remove fields, so nothing the resource hides was ever revealed. What it did was return an empty or truncated payload to a caller who had asked for nothing of the kind.

An event that has a query string (an HTTP event, a browser event) is now read through that query and nothing else, and that holds for the parameter names an application configured under `stone.resources.params`. An event with no query, such as a command or a message, is still read through `get()`, where its parameters live. Nothing changes for a request that sends no body field named like a shaping parameter.

The new tests dispatch real requests through the real router and the real HTTP event: a body field named `fields`, `view` or `include` is plain data, the query string still narrows, picks a fragment and includes a relation, and the renamed parameters are read from the query only.

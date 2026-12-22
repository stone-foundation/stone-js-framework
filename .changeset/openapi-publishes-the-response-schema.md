---
"@stone-js/openapi": patch
"@stone-js/resources": patch
---

fix(openapi): a response described by a resource is published with its schema, not an empty one

A route that answers with a resource (`resource:` on the route, a registered name, or `@Returns()` on the handler) is documented from the schema that resource publishes. For a resource built with `defineResource({ schema })` the document carried `responses.200.content["application/json"].schema = {}` instead, with no warning. An empty schema means "anything", so the contract announced a response with no shape: a generated client lost its types, and a tool reading the document learned nothing. The same resource also lost the query parameter that selects its fragments.

`defineResource` wrapped the schema in a promise even when it was handed a plain value, and the contract is derived without waiting. The promise was passed on as if it were a schema, and it serialised as `{}`. Two things change:

- `defineResource` answers a static schema, static fragments, and whatever a synchronous function builds, as the values they are. A function that returns a promise still returns one, so everything that waits for `schema()` keeps working. This also gives `@stone-js/mcp` the output schema of such a resource, which it read the same way and never found.
- A resource whose `schema()` or `fragments()` can only be had by waiting (an `async` method, or an asynchronous function given to `defineResource`) is no longer published as an empty schema. It is reported, with the route and the reason, like every other declaration that cannot be read, and the response is left without a payload schema. If its fragments are the asynchronous part, the response keeps its schema and only the selector parameter is reported. The abandoned promise no longer risks an unhandled rejection.

No type changes. A resource with a synchronous `schema()` was already documented correctly and is unchanged, and so is the request side: the body and the query a handler validates were already published with their properties, `required`, enums and nested types.

An application that defines resources with `defineResource` and publishes an OpenAPI contract should update. To have an asynchronous resource documented, return its schema from `schema()` instead of building it asynchronously.

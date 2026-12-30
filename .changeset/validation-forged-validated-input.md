---
"@stone-js/validation": patch
---

fix(validation): a client cannot put a value in the place of what a route validated

The route middleware publishes what it validated in the event's metadata, under `validatedBody`, `validatedQuery` and so on, and the documentation told handlers to read it with `event.get('validatedBody')`. `get` is a lookup of request data by field name: route parameters first, then the body, then the query string, and the metadata last. A client who sent a field called `validatedBody` in the JSON body, or `?validatedBody=...` in the query string, was read in place of the value the schema produced, so the handler received an object no schema had looked at, under a name that says it was validated. The request itself passed validation as long as its real fields were valid (a schema that does not forbid unknown keys ignores the extra one), so nothing refused it.

The middleware now refuses a request that carries a field named like a value it is about to publish, with a `ValidationError` whose issue names the field (`body.validatedBody` or `query.validatedQuery`, code `reserved`). Handlers that still read the value with `event.get` are therefore safe, and nothing changes for a request that does not try to forge one. A route that declares no validation publishes nothing and is not affected.

The way to read the published value is `event.getMetadataValue('validatedBody')`, which cannot be shadowed by anything the client sends. The comments of the module and the README now say so, and the README usage example is corrected: it validated with the `validate()` guard as a route middleware and read the body with `event.get('body')`, and answered 500 to a valid request. It now declares `validation` on the route and reads the validated body from the metadata.

The new tests send real requests through the real kernel, router and middleware with a real zod schema: an honest request reads the same value either way, and a forged body field, a forged query field and a forged field on the other source are each refused. To run them, this package now has `@stone-js/http-core`, `@stone-js/router` and `@stone-js/testing` as development dependencies.

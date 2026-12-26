---
"@stone-js/openapi": patch
---

fix(openapi): the derived document describes the application it was derived from

The document `@stone-js/openapi` derives from the routing table disagreed with the application in seven ways. Each was found by reading a derived document against the application that produced it, and each is now fixed and covered by a test that boots a real application and reads `GET /openapi.json` the way a client does.

- **A `GET` no longer comes with a `HEAD` of the same `operationId`.** The router answers `HEAD` for every `GET` and marks that route as its own. It is no longer documented, and a `HEAD` the application declared still is. Two operations that would share a name (a definition answering two methods, a route with an optional segment) are told apart: the first keeps the name, a later one takes its method as a suffix. A client generated from the document no longer has two functions of one name.
- **The module's own routes are not in the document.** `/openapi.json` and `/docs` are how the document is served, not part of what it describes, so they carry `contract: false`, the opt-out every route has.
- **A schema from a library this module cannot convert is not published as itself.** A Valibot schema used to be copied into the document as `kind`, `entries` and `~standard`. It is now `{ description, "x-stone-unconverted": "valibot" }`, a valid schema that says it was not described, and the gap is reported on the console like the others. A library that answers Standard JSON Schema is converted through it, with no dependency on the library.
- **The document is OpenAPI 3.0.3 and says so everywhere.** The README, the package description and the repository README said 3.1. What a schema brings from a later draft is now said the 3.0 way: a `null` in a type list becomes `nullable: true`, `examples` becomes `example` (a Zod schema with `.meta({ examples })` produced the keyword 3.0 does not have), `const` becomes a one-value `enum`, and a numeric `exclusiveMinimum` becomes the boolean 3.0 has.
- **`bearerAuth` is defined.** An operation required `bearerAuth` and `components.securitySchemes` was never written, which a tool reads as a requirement it cannot satisfy. Every scheme an operation requires is defined (an `http` `bearer` scheme, under the name `stone.openapi.securityScheme` gives), and a requirement written by hand that nothing defines is reported.
- **A list is an array.** A `GET` that lists a resource was documented with the schema of one item, while the resource answers an array of them. A `GET` on `/tasks` next to a `GET` on `/tasks/:id` is now documented as an array of the item. A list the router gives no sign of is stated with `collection: true` on the response, and `collection: false` states the other thing. A path that is one thing, `/me`, is not guessed into a list.
- **The server keeps its port.** The Node adapter builds `event.url` from the hostname, so a document fetched from `localhost:8080` advertised `http://localhost`. The port is now read from the `Host` header, and only the port: the hostname stays the one the adapter validated.

One more was found by the test that validates a whole derived document. A route with an optional segment (`/:lang?/about`) is documented on two paths, and the shorter one declared a `lang` path parameter its path does not have, which a 3.0 tool refuses. A path parameter is now declared only on the paths that carry it.

Nothing is added to the public surface of the package: no new export, and `api/openapi.api.txt` is unchanged. Two optional fields are new on existing types: `collection` on `OpenApiResponse`, and `securitySchemes` on the document's `components`.

An application that publishes its contract, or feeds it to a client generator or to a checker, should update.

To run the new tests, this package now has `@stone-js/http-core`, `@stone-js/resources` and `@stone-js/testing` as development dependencies.

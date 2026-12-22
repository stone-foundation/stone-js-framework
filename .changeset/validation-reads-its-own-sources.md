---
"@stone-js/validation": patch
---

fix(validation): validate() reads the body, the query and the route parameters as wholes

`validate()` and `validateEvent()` read every rule with `event.get(key)`. That broke the form the README, the site and the isomorphic-validation starter all teach, in two layers.

The first layer is when. `event.get()` asks the route for its parameters first, and the router bound the route only after its middleware had run, so `validate()` as a route middleware answered `RouterError: Event is not bound` on the first request, a 500 on a valid body as well as on an invalid one. From the second request on, it read the route parameters of the request before. The router now gives its middleware the parameters of the request being served (see the `@stone-js/router` fix of the same release).

The second layer was hidden under the first. `validate({ body: NewTask })` calls `event.get('body')`, which looks for a field **named** `body` inside the body. A valid body has none, so once the first defect was out of the way every valid body was rejected, and a body that wrapped itself in a `body` field was accepted instead. The route-level `validation` option never had this problem, because it already read whole sources.

`validate()` and `validateEvent()` now read `body`, `query` and `params` as wholes, exactly as the route's `validation` option does, with the same reader. `validate({ body: NewTask })` validates the body, `validate({ query: PageSchema })` the query string (coerced by the schema), `validate({ params: IdSchema })` the route parameters, and each issue is reported under its source (`body.title`). Any other key is still one input of the event, read with `event.get(key)`, which is what a command argument or a message attribute is.

The README example returned `event.get('body')` from the handler, which has the same problem: it now returns `event.getBody()`.

The new tests dispatch through the real router, the real pipeline and the real HTTP event: a valid body reaches the handler, an invalid one is refused with `body.title` before it runs, a field named `body` is not the body, each source is read for the request being served, and a body field cannot stand in for a route parameter or a query value. A test that passed thanks to a hand-built event whose `get('body')` answered the whole body now uses the real event. This fix needs the router fix of the same release to read route parameters from a route middleware.

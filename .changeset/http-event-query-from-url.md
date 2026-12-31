---
"@stone-js/http-core": patch
"@stone-js/validation": patch
---

fix(http-core): an HTTP event reads its query from its url when no queryString was given

`IncomingHttpEvent` built `query` from the `queryString` option alone. An event created from a URL that carries a query (`url: new URL('http://localhost/?name=Ada')`) answered an empty `query`, while its `path`, its `uri` and its `url.search` all carried `?name=Ada`: the event disagreed with itself. Every adapter passes `queryString`, so a served request was never affected, but a hand-built event, which is what a test builds, silently lost its query: `event.get('name')` was `undefined` and `event.query` empty. The browser event already fell back on the URL for the same reason.

`query` is now read from the `queryString` when one was given, and from the query of the `url` otherwise. An explicit `queryString` still wins, even an empty one, so what an adapter passes is unchanged. The `queryString` property itself is left as it was given (`undefined` when it was not). The option and the README now say so.

`@stone-js/validation` had the same kind of trap on its side, for the route parameters. `readSource(event, 'params')` answered `event.params ?? event.get('params')`. An HTTP event's `params` are the route's, so they are `undefined` until a route is resolved, which is the case for `validate({ params })` used as a kernel middleware, and the reader then fell back on `event.get('params')`, which looks for a field **named** `params` in the body the caller sent. A body `{ "params": { "id": "7" } }` passed a `params` schema that the request, with no route parameters, should have failed. An event that has `params` but no route yet now has none (`{}`), so the schema refuses what is not there. An event that declares no `params` at all (a CLI argument set, a message) is still asked for an input of that name.

The new tests build the real HTTP event: a query read from a URL, with every accessor, with the hash left out and with an explicit `queryString` winning (also when empty or when it carries a leading `?`), and the `params` source of an event no route was resolved for, through `readSource`, `validateEvent` and `validate()` as a kernel middleware.

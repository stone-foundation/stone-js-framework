---
"@stone-js/router": patch
---

fix(router): a route constrained to a host matches the host it names, and a group's host reaches its routes

A route declared with a `domain` never matched a real request the way it was written, in three separate ways.

**A host parameter was never captured.** `@Get('/t', { domain: '{tenant}.example.com' })` answered 404 on `acme.example.com`, the host it was declared for. Matching and extraction disagreed: the router decided the match on the event's host and path, then extracted the parameters from `event.getUri(true)`, which a real event answers with a full URL (`http://acme.example.com/t`) while the route's regex is the host followed by the path, with no scheme. The regex never matched, `tenant` was never read, and a required parameter turned the request into a 404. The router's own tests could not see it, because they handed it an event whose `getUri(true)` answered `localhost/path`, a shape no real event has. Extraction now reads the same two values the match was decided on, the event's host and its decoded path, so `event.get('tenant')` is `acme`. Path parameters of such a route are decoded as they are on a route without a host.

**A host with a port never matched.** A development server receives `acme.example.com:3000`, and a domain pattern is anchored, so `{tenant}.example.com` and `admin.example.com` matched in production and nowhere else. A pattern without a port now holds on every port. A pattern that spells a port out (`{tenant}.localhost:3000`) still matches that port only.

**A group's host, and its protocol, were dropped.** `@EventHandler('/a', { domain: 'admin.example.com' })` and a `defineRoutes` entry with `domain` and `children` served every host: only a `domain` written on the method itself acted. Flattening a group wrote `domain: undefined` and `protocol: undefined` onto every child, and a key that is present wins over its parent when the two are merged, even with no value. A definition that declares neither is now left without the key. A child that declares its own `domain` still wins over its group's, as every other option does.

Routes without a `domain` are unchanged.

`protocol` is not changed. As a route option it is carried but never read by the router, so it does not restrict a route to a scheme: `protocolPolicy: 'force-https'` does, and is unchanged.

An application that routes by host, a multi-tenant one above all, should update. The new tests build real `IncomingHttpEvent` instances the way the Node adapter does, through the real router and the real decorators, and `@stone-js/http-core` becomes a development dependency of this package for them.

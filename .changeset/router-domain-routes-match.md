---
"@stone-js/router": patch
---

fix(router): a route declared with a `domain` matches the request it was declared for

A route such as `@Get('/dashboard/:id', { domain: '{tenant}.example.com' })` never bound its parameters on a real HTTP event. The router raised `No value found for this key "tenant"` (a 404) for `https://acme.example.com/dashboard/42`, and answered the same for `http`. Three defects were behind it, all in how the host is compared.

**The scheme was in the way.** The regex of a domain route starts at the host (`acme.example.com/dashboard/42`), and the text it was applied to came from `event.getUri(true)`, which is a full URL (`https://acme.example.com/dashboard/42`). The router's tests passed because they handed it an event whose `getUri(true)` answered with a bare host, which no adapter does. The text is now built by the router from `event.host` and the decoded path, the same path a route without a domain binds. That also fixes a second difference: the full URL had its path encoded again, so `/files/Jos%C3%A9` gave `Jos%C3%A9` to a route with a domain and `José` to a route without one.

**A port made the host not match.** `acme.localhost:3000` is the usual way to try a multi-tenant application in development, and `{tenant}.localhost` never matched it. A domain is a host name: the port is now ignored unless the domain names one (`domain: 'localhost:3000'` still holds the route to that port).

**The dots of the domain were wildcards.** The static part of a domain was compiled as regex syntax, so `.` matched any character and `admin.example.com` also matched `admin-example.com`, a host anyone can register and point at the application. Every character of the domain is now literal. A domain is a host name, not a pattern: a route that wrote regex syntax in the static part of its domain (`{tenant}.example.(com|org)`) must declare one route per domain, which is also what `generate()` already assumed since it prints that text as is.

Behavioural tests send a real `IncomingHttpEvent` through the full kernel (`@stone-js/testing`): https and http, a host parameter with a path parameter, a literal host over a pattern, capitals, a trailing slash, a port (any, and pinned), look-alike hosts, a scheme policy, and a decoded path. Eleven of the sixteen fail on the previous code.

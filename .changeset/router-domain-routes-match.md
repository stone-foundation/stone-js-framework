---
"@stone-js/router": patch
---

fix(router): the dots of a route's `domain` are dots, not wildcards

The static part of a `domain` was compiled as regex syntax, so `.` matched any character and a route declared for `admin.example.com` also answered on `admin-example.com`, a host anyone can register and point at the application. Every character of the static part of a domain is now literal. A domain is a host name, not a pattern: a route that wrote regex syntax in the static part of its domain (`{tenant}.example.(com|org)`) must declare one route per domain, which is also what `generate()` already assumed since it prints that text as is.

The two other defects of a route declared with a `domain` (the scheme that was in the way of the parameters, and a port that kept the host from matching) are fixed, together with a group's host, in `router-domain-constraints-match`. This change keeps the tests that were written for them against the whole kernel (`@stone-js/testing`): https and http, a host parameter with a path parameter, a literal host over a pattern, capitals, a trailing slash, a port (any, and pinned), look-alike hosts, a scheme policy, and a decoded path.

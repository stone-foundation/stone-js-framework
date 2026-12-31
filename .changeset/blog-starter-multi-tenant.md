---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the multi-tenant starter resolves the tenant from the host in a guard, and its tests run the real app

The starter taught a controller scoped to `{tenant}.example.com` and read the tenant with `event.get('tenant')`. Run from the registry on 0.8.20 it did not work: a host pattern captures nothing, so every request, whatever its host, answered `200 {"tenant":"unknown","plan":"free","seats":1}`, and `?tenant=globex` answered with the globex plan, because `event.get` also reads the query string. Its README said an unmapped host "simply 404s", which was false. Its tests replaced the framework's decorators with no-ops and faked the event, so they passed while the app did not route.

The starter now follows the article: a class middleware (`ResolveTenant`) turns `event.hostname` into a tenant, answers 404 for a host that maps to nobody, stores the tenant on the event with `setMetadataValue`, and the handler reads it with `getMetadataValue`. An admin surface lives on its own host with a route-level `domain`. A forwarded host is believed only from the proxies listed in `TRUSTED_PROXY_IPS` (empty by default). The README says what 0.8.20 does and what changes when the open router pull request on host constraints merges.

The tests boot the real application with `createTestApp` and send one request per host (two tenants, an unknown tenant, another domain, the bare domain, a deeper subdomain, a port and letter case, the admin host, a tenant forged in the query string, the body or a header, forty simultaneous requests). They fail on the old starter and pass on this one. `stone test` is now the test script, `@stone-js/testing` and `@stone-js/env` are declared, the unused CLI adapter dependency is gone, and `vite` is pinned to 6 because the test runner otherwise resolves vite 8, which ignores the decorator setting `stone test` passes.

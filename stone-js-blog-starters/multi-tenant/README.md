# Multi-tenant (subdomain routing)

A Stone.js starter for **multi-tenancy by subdomain**, the recipe from
[Multi-tenancy with subdomain routing](https://stonejs.dev/blog/multi-tenant-subdomains).

`acme.example.com/dashboard` and `globex.example.com/dashboard` run the same handler and answer with
different data. An unknown host answers 404 before any handler runs, and nothing a client sends in the
query string, the body or a header can pick the tenant.

## The idea

The tenant is in the address, so it is resolved once, at the boundary, by a guard. Nothing else in the
app parses a host.

```ts
// app/ResolveTenant.ts: a class middleware, built by the container
const tenant = this.tenantService.fromHost(event.hostname) // name only, lower case, no port

if (tenant === undefined) {
  throw new NotFoundError('No tenant at ' + event.hostname) // never reaches a handler
}

event.setMetadataValue('tenant', tenant) // on this event only
return await next(event)
```

```ts
// app/TenantController.ts: the guard covers the whole controller
@EventHandler('/', { middleware: [MetaResolveTenant] })
export class TenantController {
  @Get('/dashboard')
  @JsonHttpResponse(200)
  dashboard (event: IncomingHttpEvent): Tenant {
    return event.getMetadataValue<Tenant>('tenant') as Tenant
  }
}
```

The handler reads the tenant with `getMetadataValue`, not with `event.get`. `event.get('tenant')` looks
at route parameters, then the body, then the query string, and only then the metadata, so
`?tenant=globex` would answer for a tenant the guard resolved as `acme`.

| File | What it is |
|---|---|
| `app/Application.ts` | The app: `@Routing()`, `@NodeHttp()`, `@StoneApp()`. |
| `app/TenantService.ts` | Stands in for your tenant table. `fromHost()` maps `acme.example.com` to the tenant `acme`, and any other host to nobody. |
| `app/ResolveTenant.ts` | The guard: host to tenant, or 404. |
| `app/TenantController.ts` | `GET /dashboard`, for the tenant on the event. |
| `app/AdminController.ts` | `GET /admin`, on `admin.example.com` only. |
| `app/ProxyConfiguration.ts` | Which proxies may say what the host is (see "Behind a proxy"). |
| `tests/` | Real-kernel tests, one request per host. |

## Run it

```bash
npm install
npm run dev
```

The server listens on port 8080. Set `PORT` to use another one (`PORT=3000 npm run dev`). The tenant
comes from the `Host` header, so you can try it without touching DNS:

```bash
curl -H 'Host: acme.example.com'    localhost:8080/dashboard   # {"id":"acme","plan":"enterprise","seats":250}
curl -H 'Host: globex.example.com'  localhost:8080/dashboard   # {"id":"globex","plan":"team","seats":12}
curl -H 'Host: initech.example.com' localhost:8080/dashboard   # 404, nobody by that name
curl -H 'Host: admin.example.com'   localhost:8080/admin       # {"surface":"admin"}
curl -H 'Host: acme.example.com'    localhost:8080/admin       # 404, the admin lives on its own host
curl -H 'Host: acme.example.com'    'localhost:8080/dashboard?tenant=globex'   # still acme
```

To try it in a browser, point the names at your machine in `/etc/hosts`:

```
127.0.0.1  acme.example.com  globex.example.com  admin.example.com
```

then open `http://acme.example.com:8080/dashboard`.

To use your own domain, replace `example.com` in `app/TenantService.ts` and in `app/AdminController.ts`
(and in the tests).

## Test

```bash
npm test
```

`createTestApp()` from `@stone-js/testing` boots the real app in memory and each test sends an event
through the same kernel production runs. Nothing is mocked. The tests cover each tenant on the same
route, an unknown host, another domain, the bare domain, a deeper subdomain, a port and letter case in
the host, the admin host, a tenant forged in the query string, the body and a header, and forty
simultaneous requests for two tenants.

Write a test host without a port when the route has a literal `domain` (`http://admin.example.com/admin`):
in 0.8.20 a route's `domain` is compared with the host as it is written.

## Build and preview

```bash
npm run build
npm run preview
```

## Behind a proxy

The guard trusts `event.hostname`, so a client must not be able to choose it freely. The adapter builds
the host from the `Host` header and believes an `X-Forwarded-Host` header only when the connection comes
from an address you list under `stone.http.proxies.trustedIp`, which is empty by default. In this
starter that list comes from the environment:

```bash
TRUSTED_PROXY_IPS=10.0.0.0/8 npm run preview   # your load balancer's address range, comma separated
```

Left empty, no forwarded header is believed. A forwarded host that names no tenant is a 404 like any
other.

## What this does not do

- **It routes, it does not isolate your data.** The guard tells every handler which tenant is calling.
  Keeping one tenant out of another's rows is the job of your queries: every read and write carries the
  tenant id.
- **Nothing is kept between requests.** The tenant lives on one event and is gone with it. A per-tenant
  cache, quota counter or settings store belongs to a store you choose, and the guard's lookup runs on
  every request. The table in `TenantService` is constant data standing in for that store.
- **A host is a filter, not a credential.** `domain` keeps `/admin` off the tenant hosts, it does not
  authenticate anyone. Guard those routes with auth as well.
- **The same method and path cannot be declared for two hosts.** Give each surface its own paths, as
  `/admin` is here.
- **The wildcard is infrastructure.** Pointing `*.example.com` at your deployment, and a certificate
  that covers it, are DNS and TLS work outside the framework.

## In 0.8.20, and what is in review

This starter is written for what Stone.js 0.8.20 does today. Two things in the router differ from what
you might expect, and the starter works around both:

- A `domain` set on a controller is not applied to its routes, so `AdminController` declares it on the
  route (`@Get('/admin', { domain: 'admin.example.com' })`).
- A host pattern such as `{tenant}.example.com` does not capture a route parameter, so the tenant is
  resolved from `event.hostname` in the guard.

Pull request #348 ("a route's host constraint matches its host, and a group's host reaches its routes")
is open and not merged. When it merges, a controller's `domain` reaches its routes, a host pattern
captures a route parameter, and a host written with a port matches. This starter's behaviour does not
change: the guard reads only the event and stays correct, and the route-level `domain` keeps working.
You will then be able to move the admin host to the controller, and to read a captured host parameter
where that suits you better. An unknown tenant still has to be checked against your table, which is
what the guard does.

## Notes

- `package.json` pins `vite` to 6. Without it, npm resolves the test runner's `vite` to 8, which ignores
  the decorator setting that `stone test` passes and cannot run decorated classes (`SetupError: Class
  decorators must be used with the 2023-11 decorators proposal`).
- The tsconfig keeps `experimentalDecorators: true` on purpose: the published decorator typings need it.

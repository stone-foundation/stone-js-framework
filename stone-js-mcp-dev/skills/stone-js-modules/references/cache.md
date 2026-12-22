# Cache (`@stone-js/cache`)

One store contract (`get`, `set`, `remember`, `increment`, `invalidateTags`...), the method decorators
`@Cacheable`, `@CachePut` and `@CacheEvict`, and two injected names: `cache` (the default store) and
`cacheManager` (all stores). Enabled with nothing configured, it keeps values in memory.

## Activate

Decorator form, on the application class (`@StoneApp` on the last line of the stack):

```ts
import { StoneApp } from '@stone-js/core'
import { Cache } from '@stone-js/cache'

@Cache({ driver: 'memory', ttl: 60 })
@StoneApp({ name: 'reports' })
export class Application {}
```

Blueprint form, the same module with the same keys (JavaScript):

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { cacheBlueprint } from '@stone-js/cache'

export const BlueprintApplication = defineStoneApp({ name: 'reports' }, [routerBlueprint, cacheBlueprint])

export const CacheConfig = defineConfig((blueprint) => blueprint.set('stone.cache', {
  default: 'ram',
  stores: [{ name: 'ram', driver: 'memory', ttl: 60 }]
}))
```

`@Cache({...})` declares ONE store and makes it the default. Several stores: use `stone.cache`.

## Example

A service whose result is cached and evicted by tag, and a handler that uses the injected store.

```ts
import { Service, StoneApp } from '@stone-js/core'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'
import { Cache, CacheEvict, Cacheable, type CacheStore } from '@stone-js/cache'
import type { IncomingHttpEvent } from '@stone-js/http-core'

export const computed: string[] = []

@Cache({ driver: 'memory' })
@Routing()
@StoneApp({ name: 'reports' })
export class Application {}

@Service({ alias: 'reportService' })
export class ReportService {
  @Cacheable({ ttl: 300, tags: ['reports'] })
  async monthly (year: string) {
    computed.push(year)
    return { year, total: 1234 }
  }

  @CacheEvict({ tags: ['reports'] })
  async rebuild () { return { rebuilt: true } }
}

@EventHandler('/reports')
export class ReportController {
  private readonly reports: ReportService
  private readonly cache: CacheStore

  constructor ({ reportService, cache }: { reportService: ReportService, cache: CacheStore }) {
    this.reports = reportService
    this.cache = cache
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/:year')
  async show (event: IncomingHttpEvent) {
    const year = event.getParam<string>('year', '')
    return { ...await this.reports.monthly(year), views: await this.cache.increment(`views:${year}`) }
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/rebuild')
  async rebuild () { return await this.reports.rebuild() }
}
```

- `@Cacheable` stores the result under `Class.method:<hash of the arguments>`. Pass `key: (year) => ...` to choose the key.
- `@CacheEvict({ tags })` runs the method, then drops every key written with one of those tags. `all: true` clears the store.
- `@CachePut` always runs the method and refreshes the entry.
- Without the module, these decorators call straight through and cache nothing.

## Configuration (`stone.cache`)

| Key | Meaning |
|---|---|
| `default` | Name of the store injected as `cache`. Defaults to `memory`. |
| `stores[].name` / `.driver` | A store and its driver. `memory` always exists, even when not listed. |
| `stores[].ttl` | Default time to live in SECONDS for writes that name none. `0` or absent: no expiry. |
| `stores[].prefix` | Prefix added to every key of the store. |

| Driver | Backing | Use it for |
|---|---|---|
| `memory` | the process | one instance, tests, development |
| `redis` | `ioredis` (`url`, `client` or `options`) | any deployment with more than one process |

## Pitfalls

- **Symptom:** `ContainerError: Failed to resolve a binding with a key of type string with a value of 'remember' from the service container.` (the test adapter shows `IntegrationError: The error handler for ContainerError is not provided.`).
  **Cause:** the class declared `constructor (private readonly cache: CacheStore)`. The container hands the class ITSELF, not the store, so `this.cache.remember` looks up a service named `remember`.
  **Fix:** destructure the first parameter: `constructor ({ cache }: { cache: CacheStore })`.
- **Symptom:** `ContainerError: Failed to resolve a binding with a key of type string with a value of 'reportService' from the service container.`
  **Cause:** `@Service()` without an `alias` binds nothing a handler can ask for by name.
  **Fix:** `@Service({ alias: 'reportService' })`.
- **Symptom:** `CacheError: Unknown cache driver "redis2" for store "redis2".`
  **Cause:** the driver name is not `memory` or `redis`. It is raised when the first event of the app boots, not at import.
  **Fix:** use a listed driver, or fix the typo.
- **Symptom:** the cache never hits, and a second instance of the app (a second Lambda container) recomputes.
  **Cause:** the `memory` store belongs to one process. A cold start starts empty and an eviction reaches one instance only.
  **Fix:** a `redis` store wherever the app runs more than once. The services are rebuilt per event; the VALUES live in the store.
- **Symptom:** in tests, a value written by an earlier test is still there.
  **Cause:** a memory store is kept by name for the whole process.
  **Fix:** `await CacheManager.getInstance()?.store().clear()` in `beforeEach` (`CacheManager` from `@stone-js/cache`), or give each test its own key.

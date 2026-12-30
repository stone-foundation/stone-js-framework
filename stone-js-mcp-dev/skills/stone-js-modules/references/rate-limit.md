# Rate limit (`@stone-js/rate-limit`)

A budget declared on the route, enforced before authentication, authorization and validation. Enabling
the module limits nothing: a route (or `stone.rateLimit.global`) has to declare a budget. The rule it
exists for: throttle the SUBJECT (account, mailbox, user), not only the address.

## Activate

Decorator form (`@StoneApp` on the last line of the stack):

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { RateLimit } from '@stone-js/rate-limit'

@RateLimit({ trustedAddressHeaders: ['cloudfront-viewer-address'] })
@Routing()
@StoneApp({ name: 'auth-api' })
export class Application {}
```

Blueprint form, same module, same `stone.rateLimit` keys (JavaScript):

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { rateLimitBlueprint } from '@stone-js/rate-limit'

export const BlueprintApplication = defineStoneApp({ name: 'auth-api' }, [routerBlueprint, nodeHttpAdapterBlueprint, rateLimitBlueprint])

export const RateLimitConfig = defineConfig((blueprint) => blueprint.set('stone.rateLimit.trustedAddressHeaders', ['cloudfront-viewer-address']))
```

A budget is read by the ROUTER's middleware: no `@Routing()` (or `routerBlueprint`), nothing throttles.

## Example

```ts
import { Configuration, StoneApp, type IBlueprint } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { jsonHttpResponse, type IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'
import { RateLimit } from '@stone-js/rate-limit'

@RateLimit()
@NodeHttp()
@Routing()
@StoneApp({ name: 'auth-api' })
export class Application {}

// Where the signed-in user lives: enforcement runs BEFORE authentication, so it has to be told.
@Configuration()
export class Principal {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.rateLimit.principal', (event: IncomingHttpEvent) => event.getHeader('x-user'))
  }
}

@EventHandler('/auth')
export class AuthController {
  // Two codes per mailbox per 15 minutes, whatever address the caller comes from.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/code', { rateLimit: { max: 2, window: 900, by: 'email' } })
  sendCode (event: IncomingHttpEvent) {
    return jsonHttpResponse({ sent: true, to: event.getBody<{ email: string }>({ email: '' }).email }, 200)
  }
}

// One shared ceiling for the whole group, per signed-in user: `scope` makes it a ceiling.
@EventHandler('/notes', { rateLimit: { max: 3, window: 60, by: 'user', scope: 'notes' } })
export class NotesController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/')
  list () { return jsonHttpResponse([], 200) }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  create () { return jsonHttpResponse({ id: 1 }, 201) }
}
```

- A refusal is a `429` with `Retry-After` (seconds). The error is `RateLimitError`, code `RATE_LIMIT_EXCEEDED`.
- `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` are added to a handler's response ONLY when it returns an `OutgoingHttpResponse` such as `jsonHttpResponse(...)`.
- On a handler method, `@Throttle({ max, window, by })` says the same as the route option (router needed).

## Rule keys

| Key | Meaning |
|---|---|
| `max`, `window` | Requests allowed per window, window in SECONDS. |
| `by` | Required. A request field (`'email'`, read from params, body, then query), `'a\|b'` (first present), `'user'`, `'address'`, or `(event) => string`. |
| `scope` | Share one bucket across every rule naming it. Without it a group rule counts per child route. |
| `backstop` | Per-address bucket next to a subject budget, a multiple of `max` (default 10), or `false`. |
| `limiter` | Which configured limiter counts this rule. |

Module keys under `stone.rateLimit`: `default`, `limiters[]` (`{ name, driver | factory }`), `principal`, `global`, `headers` (`false` publishes none), `trustedAddressHeaders`.

| Limiter | Counts in | Use it for |
|---|---|---|
| `memory` | the process | one instance, tests |
| `redis` | `ioredis` (`client`, `url`) | more than one process |
| `factory: () => ({ hit })` | any store you run (a table, DynamoDB) | serverless on your own store |

## Pitfalls

- **Symptom:** a group declared `max: 2` and each child route answers 2 before the first `429` (4 requests pass on 2 routes).
  **Cause:** a group rule is copied onto every child and counted per child route.
  **Fix:** name a `scope` (`scope: 'notes'`) so the children share one bucket.
- **Symptom:** a rule declared without `by` throttles the address and logs "Rate limit rule declares no `by`, so it is counted on the caller address."
  **Cause:** `by` is required by the type only; JavaScript users and untyped options get the address.
  **Fix:** write the subject, or `by: 'address'` when the address is the intent.
- **Symptom:** `by: 'user'` lets 10 times `max` through and logs "Rate limit rule names a subject the request does not carry, falling back to the address bucket".
  **Cause:** enforcement runs before authentication, so no principal exists yet.
  **Fix:** set `stone.rateLimit.principal` to a function reading it (as in the example).
- **Symptom:** a `200` carries no `RateLimit-*` header.
  **Cause:** the handler returned a plain value; only an `OutgoingHttpResponse` can carry headers.
  **Fix:** return `jsonHttpResponse(...)` (or another response object).
- **Symptom:** the limit is not a limit on Lambda or behind several instances.
  **Cause:** `memory` counts per process: every cold start and every instance grants the whole budget again.
  **Fix:** a `redis` limiter or a `factory` limiter on the store you already run. Declare it in `limiters`, never register it from a provider (the container is rebuilt per event).
- **Symptom:** in tests, a counter from an earlier test is still spent.
  **Cause:** memory counters are kept by limiter name for the process.
  **Fix:** use a distinct subject per test (another email, another `x-user`).

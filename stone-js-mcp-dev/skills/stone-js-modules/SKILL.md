---
name: stone-js-modules
description: Explains how to enable, configure and debug a Stone.js module (@stone-js/realtime, queue, event-bus, notifications, cache, rate-limit, cloud-file, openapi, mcp, mcp-dev, resources) and how to pick one, covering WebSocket channels, background jobs and retries, domain events and EventBridge, email or in-app notifications, @Cacheable and tags, 429 and Retry-After, S3 or signed upload URLs, /openapi.json and Swagger, routes as AI tools, sparse fieldsets and @Returns. Gives each module's activation (decorator and blueprint), its main stone.* keys, the rules common to every module and measured pitfalls (ContainerError, "No main event handler found", memory drivers). Load when adding or debugging any of these modules.
---

# Stone.js modules

A module is a package `@stone-js/<name>` that grafts onto the micro-kernel through a blueprint: providers,
services, middleware, routes. The core knows none of them. Each is configured under its own `stone.*` key,
works with no configuration (a memory or log driver), and loads lazily. Pick the module in the table, open its
reference for the activation, one runnable example, the keys and the measured pitfalls.

## I want X, I use Y

| I want to | Module | Decorator | Blueprint | Main keys | Reference |
|---|---|---|---|---|---|
| Push messages to browsers and clients over WebSocket channels | `@stone-js/realtime` | `@Realtime`, `@RealtimeGateway` | `realtimeBlueprint` | `stone.realtime` (`default`, `connections`) | `references/realtime.md` |
| Run work after the response, retry it, keep failures | `@stone-js/queue` | `@Queue`, `@JobHandler` | `queueBlueprint` | `stone.queue` (`default`, `connections`, `handlers`) | `references/queue.md` |
| Emit domain events to other services (EventBridge) or local listeners | `@stone-js/event-bus` | `@EventBus`, `@BusHandler` | `eventBusBlueprint` | `stone.eventBus` (`default`, `targets`, `connections`) | `references/event-bus.md` |
| Tell a person by email, in-app, SMS, in their language | `@stone-js/notifications` | `@Notifications`, `@Notice` | `notificationsBlueprint` | `stone.notifications` (`channels`, `default`, `recipients`) | `references/notifications.md` |
| Remember a result, invalidate it by tag | `@stone-js/cache` | `@Cache`, `@Cacheable` | `cacheBlueprint` | `stone.cache` (`default`, `stores`) | `references/cache.md` |
| Limit attempts per mailbox, user or address (429) | `@stone-js/rate-limit` | `@RateLimit`, `@Throttle` | `rateLimitBlueprint` | `stone.rateLimit` (`limiters`, `principal`) | `references/rate-limit.md` |
| Store files in S3, GCS or Azure, sign upload URLs | `@stone-js/cloud-file` | `@CloudFile` | `cloudFileBlueprint` | `stone.filesystem` (`default`, `disks`) | `references/cloud-file.md` |
| Publish the API contract and a Swagger page | `@stone-js/openapi` | `@OpenApi` | `openApiBlueprint` | `stone.openapi` (`info`, `servers`, `docsPath`) | `references/openapi.md` |
| Let an AI agent call my routes as tools | `@stone-js/mcp` | `@Mcp`, `@Tool` | `mcpBlueprint` | `stone.mcp` (`path`, `instructions`, `requireDescription`) | `references/mcp.md` |
| Help MY coding agent build the app (`stone mcp`) | `@stone-js/mcp-dev` | none: a devDependency | none | `mcpDev` in `stone.config.mjs` | `references/mcp-dev.md` |
| Shape what an endpoint exposes (hide fields, sparse fieldsets) | `@stone-js/resources` | `@Resources`, `@ApiResource`, `@Returns` | `resourcesBlueprint` | `stone.resources` (`registry`, `onViolation`, `envelope`) | `references/resources.md` |

`@stone-js/mcp` (the app's own routes as tools, at runtime) and `@stone-js/mcp-dev` (a dev-time stdio command that
helps you write the app) are different packages with different jobs. A `@Notice` or `@ApiResource` class activates its module by itself.
Where the app runs: `stone-js-adapters` and `stone-js-faas`. Routes: `stone-js-routing`. Tests: `stone-js-testing`.

## Two ways to enable, at parity

A module is activated by its decorator OR by its blueprint, never by a third helper, and configured under
`stone.<module>.*` (the decorator options ARE that key). Both forms are in every reference, in JavaScript and TypeScript.

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Cache } from '@stone-js/cache'

@Cache({ driver: 'memory', ttl: 60 })
@Routing()
@StoneApp({ name: 'reports' })
export class Application {}
```

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { cacheBlueprint } from '@stone-js/cache'

export const Application = defineStoneApp({ name: 'reports' }, [routerBlueprint, cacheBlueprint])
export const CacheConfig = defineConfig((blueprint) => blueprint.set('stone.cache.default', 'memory'))
```

`defineConfig` takes a FUNCTION: handed a bare object it configures nothing.

## Rules common to every module

1. **`@StoneApp(...)` is the LAST decorator, the one closest to the class.** Decorators apply bottom-up and blueprints are merged in that order, so the providers of the bottom decorator register first. With `@StoneApp` on top of `@KeyRouting()`, a gateway or listener fails with `ContainerError: Failed to resolve a binding with a key of [Function: Chat] from the service container.`
2. **Provider order matters between modules.** `@Realtime` and `@EventBus` go BELOW `@KeyRouting`/`@BusListener` (blueprints: before `keyRoutingBlueprint`), or `ContainerError: ... with a value of 'realtime' ...` (or `'eventBus'`).
3. **One kernel event handler.** `@Routing()` (HTTP routes) and `@KeyRouting()` (keys: realtime events, bus events, notices with `on`) are mutually exclusive: ``KeyRoutingError: `@KeyRouting()` and `@Routing()` are mutually exclusive``, thrown when the app is built. An app with neither fails with `SetupError: No main event handler found.` (measured with `cache` and `openapi`).
4. **Ask for a service by destructuring the first constructor parameter**: `constructor ({ cache }) {}`. A parameter property (`private readonly cache`) receives the container itself, and calling it resolves a service named after the method (`Failed to resolve a binding with a key of type string with a value of 'remember'`). Your own service needs `@Service({ alias: 'reportService' })` to be asked for by name. The function form of a handler never receives the container; providers refuse the function form.
5. **`event.get(key)` reads a field NAMED `key`.** Use `getBody()`, `getUser()`, `getParam('id')`, `event.metadata`, never `event.get('body')` or `event.get('params').id`.
6. **The kernel keeps no state between events.** The container is rebuilt per event, so even a `singleton: true` service lives one event. What must outlive an event belongs to a driver or a store you choose. The `memory` drivers (cache store, rate-limit limiter, queue connection, realtime broadcaster, event-bus connection) are per process: right for a test or one instance, wrong on a FaaS platform or behind several instances. They are also shared BY NAME across tests of one process: clear them in `beforeEach`, or use a distinct name or subject per test.
7. **Providers register on the first event.** A wrong driver (`Unknown cache driver "redis2"`) surfaces when the first event arrives, not at `createTestApp`; a mutual exclusion or a missing handler surfaces at `createTestApp`.
8. **Warnings are hidden by default.** The logger level is `error`, and most hints of a module are `warn`. Lower it while debugging: `stone.logger.level` set to `'warn'`.
9. **An error with no HTTP adapter reads `IntegrationError: The error handler for X is not provided.`** The test adapter has no `default` error handler. Add `@NodeHttp()` (or its blueprint) to turn errors into responses; the kernel also logs the real error on the console.
10. **Method decorators are 2023-11 TC39 at runtime.** In `.ts` files the typings are the legacy signature on purpose (#266): put `// @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)` on the line above each method decorator. Where `experimentalDecorators` is on (starters compile with it), the directive is "unused": delete it there. Never use `reflect-metadata`.
11. **Where a module takes your code** (a job handler, a listener, a channel, a limiter) it accepts a class, a factory or a function. A factory registered with `defineService` is bound under its ALIAS: pass the alias string as the module.
12. **Third-party services are learned with their in-process driver** (`memory`, `local`, `log`): the example runs with no account. The real drivers (Redis, SQS, EventBridge, S3, SMTP) are named in a table in each reference.
13. **Keep the domain platform-agnostic.** No HTTP, CLI or browser vocabulary in a handler that a queue, a bus or a gateway also calls.

## Test idiom

```ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const app = await createTestApp({ modules: [Application, ReportController], envFile: false })
const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/reports/2026' }))
response.json()    // a plain 200 has statusCode undefined: treat it as 200
```

Event-driven apps are tested through the real adapter: `const handler = await stoneApp({ modules }).run(); await handler(rawEvent, {})` (a failing invocation rejects). See `stone-js-testing` and `stone-js-faas`.

## Verify with the MCP tools

With `stone mcp` running (see `references/mcp-dev.md`): `stone_routes` lists the routes a module added (`/openapi.json`, `/mcp`), `stone_config` reads a resolved `stone.*` key (`stone.cache`, `stone.queue`), `stone_key_routes` lists the key routes of realtime, bus and notices, `stone_providers` shows which module providers registered.

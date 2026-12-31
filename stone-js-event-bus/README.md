# Stone.js - Event Bus

[![npm license](https://img.shields.io/npm/l/@stone-js/event-bus)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/event-bus)](https://www.npmjs.com/package/@stone-js/event-bus)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/event-bus)](https://www.npmjs.com/package/@stone-js/event-bus)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

**Agnostic cloud event bus for Stone.js.** `emit` on one side, `@OnBusEvent` on the other. The core `EventEmitter` already handles in-process events; this module handles the cloud: publish domain events to the `local` target and/or your cloud connection, and route incoming bus events to their handlers via the `key-router`, on **any** simple cloud adapter (AWS Lambda, GCP, Azure...). No dedicated adapter: the listener side injects itself as the kernel event handler, exactly like `@stone-js/router`. The core is never touched.

---

## Installation

```bash
npm install @stone-js/event-bus

# the EventBridge driver (optional peer, imported lazily):
npm install @aws-sdk/client-eventbridge
```

> Peer dependency: `@stone-js/core`. `@aws-sdk/client-eventbridge` is an optional peer, imported lazily.

## Emit

```ts
import { StoneApp } from '@stone-js/core'
import { EventBus } from '@stone-js/event-bus'

@EventBus({ driver: 'eventbridge', source: 'my.app' })
@StoneApp({ name: 'orders' })
export class Application {}
```

`eventBus` is injected. The container builds a class by handing it itself, so a class names what it needs by
destructuring its first parameter, never by declaring it as a parameter property. Emit to the default targets, or
pick them per call:

```ts
import type { EventBusManager } from '@stone-js/event-bus'

export class OrderService {
  private readonly eventBus: EventBusManager

  constructor ({ eventBus }: { eventBus: EventBusManager }) {
    this.eventBus = eventBus
  }

  async ship (order: { id: string }) {
    // reaches in-process listeners AND the cloud bus: same code, monolith or distributed
    await this.eventBus.emit('order.shipped', { id: order.id }, { targets: ['local', 'eventbridge'] })
  }
}
```

- `local` uses the app's own `EventEmitter` (used, never modified).
- `eventbridge` is the connection `@EventBus` builds from its `driver` (a connection takes the name of its driver unless you give it a `name`). It publishes through EventBridge `PutEvents`.

### When a target fails

`emit` waits for every target, in order, and **every target is attempted**: a target that fails never keeps the next ones from receiving the event. Once all have been tried, `emit` rejects: with the target's own error when one target failed, or with an `AggregateError` (one error per failed target, in target order) when several did.

EventBridge answers `PutEvents` with HTTP 200 even when it refuses an event (throttling, a malformed entry). The driver reads the verdict in the response, and `emit` rejects with an `EventBusError` whose `code` is the entry's `ErrorCode` and whose `metadata` carries `ErrorCode`, `ErrorMessage` and the response `Entries`.

## Listen (on any cloud adapter)

The listener side is the light key-router from `@stone-js/router`: `@BusListener`, `@BusHandler` and
`@OnBusEvent` are bus-flavoured aliases of `@KeyRouting`, `@KeyHandler` and `@OnKey`. It installs
itself as the kernel event handler and plugs onto a simple cloud adapter (here AWS Lambda); the
adapter receives the event, the light router routes it to the handler.

```ts
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { BusListener, BusHandler, OnBusEvent } from '@stone-js/event-bus'

@BusListener({ source: 'detail-type' })   // which incoming property carries the routing key
@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {}

@BusHandler()
export class Orders {
  @OnBusEvent('order.shipped')   async onShipped (payload) { /* … */ }
  @OnBusEvent('order.cancelled') async onCancelled (payload) { /* … */ }
}
```

The routing-key `source` defaults to `detail-type` (where the EventBridge driver puts the event name,
so the pair round-trips). It is not hard-coded: set another property, or pass a full `extractor`
via `@BusListener({ extractor })` for any bus shape.

## Drivers

| driver        | backing       | notes                                                          |
| ------------- | ------------- | -------------------------------------------------------------- |
| `local`       | built-in      | The app's `EventEmitter`. In-process delivery.                 |
| `memory`      | built-in      | Records emitted messages (tests / local dev).                  |
| `eventbridge` | AWS SDK       | `PutEvents` (Source / DetailType / Detail). Rules fan out to consumers. |

## License

[MIT](./LICENSE)

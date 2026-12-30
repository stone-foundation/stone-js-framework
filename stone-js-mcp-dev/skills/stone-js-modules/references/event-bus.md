# Event bus (`@stone-js/event-bus`)

`emit` on one side, `@OnBusEvent` on the other. The core `EventEmitter` already handles in-process
events; the bus adds the cloud: `eventBus.emit(name, payload, { targets })` reaches in-process
listeners (`local`) and/or a cloud connection, and incoming bus events are routed to handlers by the
key router, on any simple cloud adapter. There is no bus adapter: the listener side installs itself
as the kernel event handler. Injected names: `eventBus` and `eventBusManager`.

## Activate

Decorator form. Two halves, `@EventBus` (emit) and `@BusListener` (listen), and the `@StoneApp` last line:

```ts
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { BusListener, EventBus } from '@stone-js/event-bus'

@BusListener({ source: 'detail-type' })
@EventBus({ driver: 'eventbridge', source: 'my.app' })
@AwsLambda()
@StoneApp({ name: 'fulfilment' })
export class Application {}
```

Blueprint form, same module, same keys (JavaScript). `eventBusBlueprint` goes BEFORE `keyRoutingBlueprint`:

```js
import { defineConfig, defineEventListener, defineService, defineStoneApp } from '@stone-js/core'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
import { keyRoutingBlueprint, defineKeyRoute } from '@stone-js/router'
import { eventBusBlueprint } from '@stone-js/event-bus'

export const heard = []

export class Orders {
  constructor ({ eventBus }) { this.eventBus = eventBus }

  async onPlaced (payload) {
    await this.eventBus.emit('order.shipped', { id: payload.id })
    return { shipped: payload.id }
  }
}

export const BlueprintApplication = defineStoneApp({ name: 'fulfilment' }, [awsLambdaAdapterBlueprint, eventBusBlueprint, keyRoutingBlueprint])
export const OrdersService = defineService(Orders, { isClass: true, alias: 'orders' })
export const AuditTrail = defineEventListener((payload) => { heard.push(payload) }, { event: 'order.shipped' })
export const BusConfig = defineConfig((blueprint) => {
  blueprint.set('stone.eventBus', { default: 'cloud', targets: ['local', 'cloud'], connections: [{ name: 'cloud', driver: 'memory' }] })
  blueprint.set('stone.keyRouting.definitions', [defineKeyRoute('order.placed', Orders, { isClass: true, action: 'onPlaced' })])
})
```

## Example

The consumer of `order.placed` ships the order and announces `order.shipped` to everyone: the
application's own listeners and the `cloud` connection (`memory` here, `eventbridge` in production).

```ts
import { Listener, StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { BusHandler, BusListener, EventBus, OnBusEvent, type EventBusManager } from '@stone-js/event-bus'

export const heard: unknown[] = []

@BusListener()
@EventBus({ driver: 'memory', name: 'cloud' })
@AwsLambda()
@StoneApp({ name: 'fulfilment' })
export class Application {}

// An in-process listener of the application's own emitter: it hears what `emit` sends to `local`.
@Listener({ event: 'order.shipped' })
export class AuditTrail {
  handle (payload: unknown) { heard.push(payload) }
}

@BusHandler()
export class Orders {
  private readonly eventBus: EventBusManager

  constructor ({ eventBus }: { eventBus: EventBusManager }) { this.eventBus = eventBus }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnBusEvent('order.placed')
  async onPlaced (payload: { id: string }) {
    await this.eventBus.emit('order.shipped', { id: payload.id })
    return { shipped: payload.id }
  }
}
```

- A handler receives `(payload, event)`: the payload is the event's `detail`.
- The routing key is read from the raw event's `detail-type` by default (where EventBridge puts the name). `@BusListener({ source: 'type' })` names another property; `@BusListener({ extractor })` handles any shape.
- `emit(name, payload, { targets: ['local'] })` picks the targets. `@EventBus({ driver })` defaults them to `['local', <connection name>]`.
- Every target is attempted. When one fails, `emit` rejects with that error; when several do, with an `AggregateError`.

## Configuration

`stone.eventBus` (emit side):

| Key | Meaning |
|---|---|
| `default` | Connection returned by `eventBus.connection()`. Defaults to `local`. |
| `targets` | Targets of an `emit` that names none. Defaults to `['local']`. |
| `connections[]` | `{ name, driver, ...driverOptions }`. `local` always exists. |

`stone.keyRouting` (listen side): `source` (default `detail-type`), `extractor`, `strict`, `definitions`, `handlers`.

| Driver | Backing | Use it for |
|---|---|---|
| `local` | the application's `EventEmitter` | in-process delivery |
| `memory` | an array (`events`) | tests, development |
| `eventbridge` | `@aws-sdk/client-eventbridge` (`busName`, `region`, `source`, `client`) | the cloud |

## Pitfalls

- **Symptom:** a raw event is accepted and the invocation answers `{}`: no handler ran.
  **Cause:** unmatched or key-less events are ignored by default. The key is `detail-type`, so another shape (`type`, `eventType`) yields no key.
  **Fix:** `@BusListener({ source: 'type' })` or an `extractor`; `@BusListener({ strict: true })` turns a miss into a failed invocation: `KeyRoutingError: No handler registered for key "nothing.here".`
- **Symptom:** `ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'eventBus' from the service container.`
  **Cause:** `@BusListener` is applied before `@EventBus` (written below it), and the key router builds the handlers while it registers.
  **Fix:** `@BusListener` above `@EventBus` in the stack (blueprints: `eventBusBlueprint` first).
- **Symptom:** ``KeyRoutingError: `@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.``
  **Cause:** a bus listener is a key-routed application; the full router is the other kernel event handler.
  **Fix:** the consumer is its own application, without `@Routing()`.
- **Symptom:** `EventBusError: No event-bus connection registered under "queue".`
  **Cause:** `emit(..., { targets: ['queue'] })` names a connection that was never declared.
  **Fix:** declare it under `stone.eventBus.connections`, or fix the name.
- **Symptom:** `EventBusError: Unknown event-bus driver "kafka" for connection "kafka".`
  **Cause:** only `local`, `memory` and `eventbridge` ship.
  **Fix:** one of those.
- **Symptom:** EventBridge refuses an entry and the function still returned 200.
  **Cause:** `PutEvents` answers 200 with a per-entry failure. The driver reads it and `emit` rejects with an `EventBusError` whose `code` is the entry's `ErrorCode`.
  **Fix:** catch that rejection where it matters (`error.metadata.ErrorMessage`).

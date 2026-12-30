# Realtime (`@stone-js/realtime`)

One `Broadcaster` API (`to(channel).emit(event, payload)`, `on`, `members`) behind two injected names:
`realtime` (the default connection) and `realtimeManager`. Gateways react to connections and channel
events through the key router. The WebSocket server itself is an adapter (`@stone-js/node-ws-adapter`,
`@stone-js/aws-apigw-ws-adapter`: see `stone-js-adapters`).

## Activate

Decorator form. `@StoneApp` is the LAST line of the stack (applied first, see the stack rule in `SKILL.md`):

```ts
import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'

@Realtime({ driver: 'memory' })
@StoneApp({ name: 'chat' })
export class Application {}
```

Blueprint form, with the gateway declared by hand (JavaScript). A class used by a key route must be a
service, so it is registered with `defineService`:

```js
import { defineConfig, defineService, defineStoneApp } from '@stone-js/core'
import { keyRoutingBlueprint, defineKeyRoute } from '@stone-js/router'
import { realtimeBlueprint, eventKey } from '@stone-js/realtime'

export class Greeter {
  constructor ({ realtime }) { this.realtime = realtime }

  async onMessage (payload) {
    await this.realtime.to('room:1').emit('message', { ...payload, greeted: true })
    return { delivered: true }
  }
}

export const BlueprintApplication = defineStoneApp({ name: 'chat' }, [realtimeBlueprint, keyRoutingBlueprint])
export const GreeterService = defineService(Greeter, { isClass: true, alias: 'greeter' })
export const GreeterRoutes = defineConfig((blueprint) => blueprint.set('stone.keyRouting.definitions', [
  defineKeyRoute(eventKey('room:1', 'message'), Greeter, { isClass: true, action: 'onMessage' })
]))
```

## Example

A gateway: `@RealtimeGateway()` is `@KeyHandler()`. Its methods are routed by a key: `connect`,
`disconnect`, `message`, `error`, `subscribe`, `unsubscribe` or `event:<channel>:<event>`.

```ts
import { StoneApp } from '@stone-js/core'
import { Realtime, RealtimeGateway, OnConnect, OnEvent, connectionOf, type Broadcaster } from '@stone-js/realtime'

export const joined: string[] = []

@RealtimeGateway()
export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnConnect()
  onConnect (_: unknown, event: any) { joined.push(connectionOf(event)?.id ?? 'unknown') }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnEvent('room:1', 'message')
  async onMessage (payload: { text: string }, event: any) {
    await this.realtime.to('room:1').emit('message', { ...payload, from: connectionOf(event)?.id })
    return { delivered: true }
  }
}

@Realtime({ driver: 'memory' })
@StoneApp({ name: 'chat' })
export class Application {}
```

- A keyed handler receives `(payload, event)`. Read the connection with `connectionOf(event)`, never `event.get('connection')`.
- An HTTP service emits the same way: ask for `{ realtime }`, call `await realtime.to(channel).emit(event, payload)`.
- `RealtimeClient.create({ url })` is the same API on the frontend (`ws` is needed in Node).

## Configuration (`stone.realtime`)

| Key | Meaning |
|---|---|
| `default` | Name of the connection injected as `realtime`. Defaults to `memory`. |
| `connections[]` | `{ name, driver, prefix, ...driverOptions }`. `memory` always exists. |
| `url` | WebSocket endpoint used by `RealtimeClient`. |

| Driver | Backing | Use it for |
|---|---|---|
| `memory` | the process | one node, tests |
| `redis` | `ioredis` (`url`, `client`, `options`) | fan-out across nodes |

## Pitfalls

- **Symptom:** ``KeyRoutingError: `@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.``
  **Cause:** a gateway makes the application a key-router; the full router is the other kernel event handler.
  **Fix:** one kernel, one event handler. Keep the HTTP routes in an application with `@Routing()` and the gateways in another; both emit through `realtime`.
- **Symptom:** `ContainerError: Failed to resolve a binding with a key of [Function: Chat] from the service container.`
  **Cause:** `@StoneApp` sits ABOVE `@KeyRouting()` in the stack, so the key router's provider registers before the core provider that binds the gateway.
  **Fix:** `@StoneApp` on the last line of the stack, closest to the class.
- **Symptom:** `ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'realtime' from the service container.`
  **Cause:** providers register in the order of the stack (or of the blueprint list), and the key router builds the gateways while it registers: `realtime` must already be bound.
  **Fix:** `realtimeBlueprint` before `keyRoutingBlueprint`; in a decorator stack `@Realtime` BELOW `@KeyRouting` (a gateway class alone, as in the example, is already safe).
- **Symptom:** a message reaches no handler and nothing fails (an empty response).
  **Cause:** the key is `event:<channel>:<event>`: a different channel or event name matches nothing, and unmatched keys are ignored.
  **Fix:** check the spelling, or `@KeyRouting({ strict: true })` to get `KeyRoutingError: No handler registered for key "event:room:2:message".`
- **Symptom:** `RealtimeError: Unknown realtime driver "nats" for connection "nats".`
  **Cause:** only `memory` and `redis` ship.
  **Fix:** one of those.
- **Symptom:** a message emitted on one node is not seen on another.
  **Cause:** `memory` fans out inside one process.
  **Fix:** the `redis` connection, or the platform's own fan-out adapter.

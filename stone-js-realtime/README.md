# Stone.js - Realtime

[![npm license](https://img.shields.io/npm/l/@stone-js/realtime)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/realtime)](https://www.npmjs.com/package/@stone-js/realtime)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/realtime)](https://www.npmjs.com/package/@stone-js/realtime)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

**Agnostic, plug-and-play realtime for Stone.js.** One `Broadcaster` API for the backend and the frontend: publish an event on a channel, subscribe a listener, read presence. One connection contract, pluggable drivers (memory now, Redis via `ioredis`, provider fan-out next), gateways with `@OnConnect`/`@OnEvent`, an isomorphic client, and a `realtime` broadcaster injected in the container. The core is never touched.

---

## Installation

```bash
npm install @stone-js/realtime

# for the Redis (multi-node) fan-out (optional):
npm install ioredis

# for the Node client (optional; the browser uses the global WebSocket):
npm install ws
```

> Peer dependency: `@stone-js/core`. `ioredis` and `ws` are optional peers, imported lazily only when used.

## Enable it

Declarative (single connection):

```ts
import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'

@Realtime({ driver: 'redis', options: { host: 'localhost', port: 6379 } })
@StoneApp({ name: 'app' })
export class Application {}
```

`@Realtime` takes the settings of one connection. One of its options is not about the connection: `clientUrl` is the WebSocket endpoint the isomorphic client connects to (see [On the frontend](#on-the-frontend)). It is not the address of Redis: that is `url`, `options` or `client`, here as in every other module.

`@Realtime()` with no argument enables the module with its defaults, an in-memory connection, exactly as registering `realtimeBlueprint` does; the `driver` is only needed to choose another one.

Imperative / multi-connection via `stone.realtime`:

```ts
import { defineConfig } from '@stone-js/core'

export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.realtime', {
  default: 'redis',
  connections: [
    { name: 'redis', driver: 'redis', url: 'redis://localhost:6379', prefix: 'rt' },
    { name: 'local', driver: 'memory' }
  ]
}))
```

## Broadcast

The default broadcaster is injected as `realtime`. The container builds a class by handing it itself, so a class
names what it needs by destructuring its first parameter, never by declaring it as a parameter property:

```ts
import type { Broadcaster } from '@stone-js/realtime'

export class OrderService {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) {
    this.realtime = realtime
  }

  async ship (order: { id: number }) {
    await this.realtime.to(`order:${order.id}`).emit('shipped', { at: Date.now() })
  }
}
```

## Listen with a gateway

A gateway is a plain, dependency-injected class; its methods react to lifecycle and channel events:

```ts
import { RealtimeGateway, OnConnect, OnDisconnect, OnEvent, connectionOf, type Broadcaster } from '@stone-js/realtime'

@RealtimeGateway()
export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) {
    this.realtime = realtime
  }

  @OnConnect()    onConnect (_, event) { const connection = connectionOf(event) /* … */ }
  @OnDisconnect() onLeave (_, event)   { /* … */ }

  @OnEvent('room:1', 'message')
  async onMessage (payload, event) {
    await this.realtime.to('room:1').emit('message', payload)
  }
}
```

Every keyed handler receives `(payload, event)`; reach the originating connection with `connectionOf(event)`. The full set of method decorators: `@OnConnect`, `@OnDisconnect`, `@OnMessage`, `@OnError`, `@OnSubscribe`, `@OnUnsubscribe` and `@OnEvent(channel, event)`, thin aliases of the light router's `@OnKey` (and `@RealtimeGateway` is `@KeyHandler`).

## On the frontend

The isomorphic client speaks the same `Broadcaster` API, so the code that emits and listens is written once:

```ts
import { RealtimeClient } from '@stone-js/realtime'

const realtime = RealtimeClient.create({ url: 'wss://api.example.com/ws' })

realtime.on('room:1', (message) => render(message.payload))
await realtime.to('room:1').emit('message', { text: 'hi' })
```

When the client is built by the container, its endpoint is `stone.realtime.clientUrl` (or `@Realtime({ clientUrl })`).

`connect()` rejects, with a `RealtimeError` that names the endpoint, when the connection cannot be opened. After that, and after a connection that drops, the client reconnects on its own, with an exponential backoff that is capped and jittered, and asks again for every channel it listens to. `close()` stops it. It is on by default and tunable (`stone.realtime.reconnect` for the container's client):

```ts
RealtimeClient.create({
  url: 'wss://api.example.com/ws',
  reconnect: { initialDelay: 500, maxDelay: 30000, factor: 2, jitter: 0.5, maxAttempts: Infinity } // these are the defaults
})

RealtimeClient.create({ url: 'wss://api.example.com/ws', reconnect: false }) // never reconnect
```

## Drivers

| driver     | backing        | notes                                                                              |
| ---------- | -------------- | ---------------------------------------------------------------------------------- |
| `memory`   | built-in       | In-process fan-out. Zero-config default; single node.                              |
| `redis`    | `ioredis`      | Pub/sub fan-out across every node: each node delivers to the sockets it holds, once.|
| `provider` | coming next    | Cloud fan-out (EventBridge, Momento, Ably) wired as a driver, never grafted onto core. |

A connection the shipped drivers do not cover is declared next to the others, with a `factory` instead of a `driver`. It is called on first use with the connection's options and the container the connection is built in:

```ts
{ name: 'ably', factory: (config, container) => new AblyBroadcaster(container.make('ablyClient')) }
```

Declare it in `connections`, not on the manager from a provider: the container is built again for every event, so a factory registered on the manager during one event is gone for the next. A connection with no `driver` is a `memory` one; a connection with neither a known `driver` nor a `factory` is refused with a `RealtimeError` when the module registers.

### Redis across several nodes

`broadcast` publishes on Redis and nothing else. Every node that has something to deliver to (a socket in its connection store, or a listener) subscribes once, for everything under its `prefix`, and hands each message to the sockets that are members of the channel, the node that published included, so a socket is sent a message once. A node that only publishes opens one Redis connection and subscribes to nothing. The connections belong to the connection name, not to a request: they are opened once and shared by everything that asks for that name, and `await broadcaster.close()` ends them on shutdown. Delivery is at-most-once, as Redis pub/sub is, and presence is read from the connection store, which for the in-memory one is the sockets of this node.

> The WebSocket server that holds connections ships as a separate adapter (`node-ws`, `aws-apigw-ws`); it populates the connection store and dispatches lifecycle events into the same router.

## License

[MIT](./LICENSE)

# Realtime chat

A Stone.js starter for **channels, presence and broadcast over WebSockets**: a chat room in two
files, from the recipe [Realtime features](https://stonejs.dev/blog/real-time-features). It boots,
builds and is tested against the real Node WebSocket adapter with real sockets.

## What's inside

- `@NodeWs()` runs a `ws` server inside a long-lived Node process (`ws://localhost:8080`) and turns each
  socket event (connect, subscribe, message, disconnect) into an event for the kernel.
- `@Realtime({ driver: 'memory' })` gives the app a broadcaster and a connection store, the thing that
  knows who is subscribed to what.
- `app/ChatGateway.ts` is the whole chat. Its handlers receive `(payload, event)`:

  | Handler | Runs when | What it does |
  |---|---|---|
  | `@OnSubscribe()` | a socket joins a channel | announces `presence { joined, online }` on that channel |
  | `@OnEvent('room:general', 'message')` | a client sends a `message` on the room | broadcasts it to every member of the room |
  | `@OnDisconnect()` | a socket goes away | announces `presence { left, online }` on the room, with the count after it left |

- `scripts/chat.mjs` is a small terminal client, so you can try the room without writing a front end.

A socket that stays open belongs to the adapter. What reaches your code are the things that happen on
it, and each one is its own event, resolved in its own container, by a fresh instance of the gateway.
Nothing is kept in the gateway between two frames: presence is a read of the connection store
(`members(channel)`), and the store you choose decides where that lives. Here it is the memory of the
process.

## Run it

```bash
npm install
npm run dev          # ws://localhost:8080
```

Then, in two other terminals, join the room and type:

```bash
npm run chat -- ana
npm run chat -- bob
```

Each line you type is sent to the room. Ana's terminal prints what the room says:

```text
* conn_1 joined, 1 online
* conn_2 joined, 2 online
ana: hello bob
bob: hi ana
* conn_2 left, 1 online
```

Connection ids are counted from the server's start, so the first socket is `conn_1`.

The server listens on `ws://localhost:8080`, the adapter's default `stone.adapter.url`. To change it,
pass the option on the decorator, `@NodeWs({ url: 'ws://localhost:3000' })`: the server binds the host
and port of that URL (its scheme and path are ignored).

## The wire protocol

Any WebSocket client can take part: the protocol is three JSON frames, sent by the client.

```json
{ "type": "subscribe", "channel": "room:general" }
{ "channel": "room:general", "event": "message", "payload": { "from": "ana", "text": "hello" } }
{ "type": "unsubscribe", "channel": "room:general" }
```

A message needs `event`, not `type`: `{ "type": "message", ... }` names no event and reaches nobody.
The server pushes frames of the same shape, `{ channel, event, payload }`: `presence` and `message`.
Joining the room is a `subscribe` frame; being connected is not enough to hear it.

In a browser, or in any JavaScript and TypeScript client, `RealtimeClient` from `@stone-js/realtime`
sends these frames for you, through the same `Broadcaster` API the server uses:

```ts
const realtime = RealtimeClient.create({ url: 'ws://localhost:8080' })
realtime.on('room:general', (message) => console.log(message.event, message.payload))
await realtime.to('room:general').emit('message', { from: 'ana', text: 'hello' })
```

## Test

```bash
npm test             # stone test (Vitest)
npm run typecheck
```

`tests/chat.spec.ts` starts the real `Application` and `ChatGateway` with the real WebSocket adapter
on a free port, connects real `ws` sockets and sends the frames above. It checks who is told about a
join and a leave, with which count, that a message reaches every member of the room and nobody else,
that channels stay apart, that a socket that has not joined hears nothing, and that the terminal
client of this README works. Nothing from `@stone-js/*` is mocked.

## Build and run the bundle

```bash
npm run build
node dist/server.mjs        # or: npm run preview
```

## What this does not do

- **A socket belongs to one node, and so does presence.** The `memory` driver reaches the sockets of
  its own Node process. The `redis` driver publishes every broadcast on a Redis channel, and each node
  delivers it, once, to the sockets it holds, so several socket servers behind a load balancer share
  broadcasts (delivery is at-most-once, as Redis pub/sub is). Presence is read from the connection
  store, and the default store is memory: `members()` counts the sockets of this node.
- **A process runs one adapter.** `@RealtimeGateway` and `@Routing()` can live in the same application
  (an event that carries a routing key goes to the gateway, any other to the path router), so an HTTP
  API and this gateway can share a codebase. The process still serves one of them: the one its adapter
  selection picks. The socket server and the HTTP server are two processes, and a memory broadcaster
  does not cross the line between them. An HTTP adapter next to a gateway without `@Routing()` refuses
  to start with a `KeyRoutingError` that says to add it.
- **No access control on channels or connections.** A subscribe frame is recorded before
  `@OnSubscribe` runs, and an error in the handler does not undo it, so a channel name is not a
  secret. The gateway gets the connection and the frame, not the upgrade request, so there are no
  headers, cookies or query string to authenticate with, and a member is a connection id (`conn_1`,
  `conn_2`, counted from the server's start), not a user. Mapping one to the other is yours.
- **Live delivery only.** A broadcast reaches the members it finds when it runs. Nothing is queued for
  a client that is offline or replayed later. `RealtimeClient` reconnects with a capped, jittered
  backoff and listens again to its channels, but what was sent while it was away is gone. Its
  `connect()` rejects with a `RealtimeError` that names the endpoint when it cannot connect.
- **Not wired for API Gateway.** `@stone-js/aws-apigw-ws-adapter` needs more wiring than this starter
  has: a provider that registers the DynamoDB-backed broadcaster as the default, and a gateway that
  reads it from `realtimeManager.connection()` when it answers. The adapter hands the Management API
  endpoint of each event to that broadcaster. The article lists what it takes.

## Notes

- `vite` is pinned below 8 in `devDependencies`. Vite 8 does not lower the 2023-11 decorators, so
  `npm test` would fail on the first decorated class.
- `app/compat.ts` is no longer used (two shims for a release that read the socket event the wrong way).
  Delete it.
- `stone.config.mjs` has nothing to set: `stone build` bundles `ws` and evaluates it before the
  application starts.

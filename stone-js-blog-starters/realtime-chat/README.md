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

> **On 0.8.20, the first socket a freshly started server accepts is not registered** (fix in review:
> PR #344). It can send, but it joins nothing and hears nothing. So open one throwaway connection
> first, and stop it:
>
> ```bash
> npm run chat -- warmup     # then Ctrl+C
> ```
>
> The tests do the same thing. Once a release with the fix is installed, this step is no longer
> needed.

Then, in two other terminals, join the room and type:

```bash
npm run chat -- ana
npm run chat -- bob
```

Each line you type is sent to the room. Ana's terminal prints what the room says:

```text
* conn_2 joined, 1 online
* conn_3 joined, 2 online
ana: hello bob
bob: hi ana
* conn_3 left, 1 online
```

Connection ids are counted from the server's start, so `conn_1` was the throwaway one.

The server listens on `ws://localhost:8080`, the adapter's default `stone.adapter.url`. To change it,
pass the option on the decorator, `@NodeWs({ url: 'ws://localhost:3000' })`: the server binds the host
and port of that URL. It works at run time, but 0.8.20 does not declare `url` in the decorator's options
type (also fixed by PR #344), so `npm run typecheck` flags it until then.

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

- **One process holds the sockets.** The `memory` driver reaches the sockets of its own Node process.
  The `redis` driver publishes every broadcast on a Redis channel, for listeners you register with
  `realtime.on()`, but the Node adapter does not subscribe its sockets to it, so several socket
  servers behind a load balancer do not share presence or broadcasts.
- **A gateway app is not an HTTP app.** `@RealtimeGateway` makes the key router the kernel's event
  handler, and that cannot live in the same app as the HTTP router: adding `@NodeHttp` to the
  `Application` makes it refuse to start with a `KeyRoutingError`. The socket server and an HTTP API
  are two apps.
- **No access control on channels or connections.** A subscribe frame is recorded before
  `@OnSubscribe` runs, and an error in the handler does not undo it, so a channel name is not a
  secret. The gateway gets the connection and the frame, not the upgrade request, so there are no
  headers, cookies or query string to authenticate with, and a member is a connection id (`conn_2`,
  counted from the server's start), not a user. Mapping one to the other is yours.
- **Live delivery only.** A broadcast reaches the members it finds when it runs. Nothing is queued for
  a client that is offline or replayed later, and `RealtimeClient` does not reconnect or resubscribe
  on its own.
- **Not wired for API Gateway.** `@stone-js/aws-apigw-ws-adapter` needs more wiring than this starter
  has: a different broadcaster and connection store, and a way to reach the Management API from the
  gateway. The article lists what it takes.

## Notes on 0.8.20

Four things in this starter exist because of the installed versions, and each says so where it lives.
Remove them when you move to a release that has the fix.

- `app/compat.ts` and the `@KeyRouting({ extractor })` line of `app/Application.ts`: `@stone-js/router`
  and `@stone-js/realtime` 0.8.20 read the socket event the wrong way (`event.get('metadata')`), so no
  gateway method is ever called. Fix in review: PR #307. The two shims read `event.metadata`, which is
  right before and after the fix.
- `stone.config.mjs` keeps `ws` out of the server bundle. Inside it, `ws` is evaluated after the entry
  has started the adapter, and the server dies at boot with `WebSocketServer is not a constructor`.
- `vite` is pinned below 8 in `devDependencies`. Vite 8 does not lower the 2023-11 decorators, so
  `npm test` would fail on the first decorated class.
- The throwaway first connection, described above (PR #344).

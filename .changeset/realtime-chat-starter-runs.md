---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the realtime-chat starter boots, builds and chats, and its tests can fail

The starter did not start. Its `Application` declared `@NodeHttp({ default: true })` next to the WebSocket adapter and a `@RealtimeGateway`, and the app refused to boot:

```
KeyRoutingError: `@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.
```

`npm run dev` crashed with it. Its four tests passed anyway, because they replaced every decorator of `@stone-js/*` with a no-op and called the gateway methods on a hand-made event, so they could not see a missing adapter, a gateway that is never called, or a server that does not start.

What was wrong, and what the starter does now:

- It is a WebSocket app and nothing else: `@NodeWs()` is the one adapter. `@NodeHttp` and `@NodeConsole` are gone, and so are their packages.
- The gateway announced `joined` on connect, to a room the socket had not joined, so the announcement reached nobody. It announces in `@OnSubscribe`, on the channel that was joined, with the number of members read from the connection store, and `@OnDisconnect` announces the new count.
- The README sent `{ "type": "message", "channel", "payload" }`, which names no event and never reaches `@OnEvent`. It now documents the three frames the adapter understands, and a test sends the old shape to show it is ignored.
- The README said to switch to Redis to scale across nodes. The Redis driver publishes every broadcast, but the Node adapter does not subscribe its sockets to it, so nothing reaches a socket on another node; the `redis: { url }` option it showed was not read at all. The README now says what one process holds, and what the starter does not do.
- The tests start the real `Application` and `ChatGateway` on a free port with the real Node WebSocket adapter and drive them with real `ws` sockets: who is told about a join and a leave, with which count, who receives a message, that channels stay apart, that a socket which has not joined hears nothing, and the terminal client of the README. They fail on the previous starter (8 of 8, with the `KeyRoutingError`) and pass on this one.
- `npm run chat -- <name>` is a small terminal client, so the README can be followed without writing a front end.
- `npm test` runs `stone test`, and `vite` is pinned below 8 in `devDependencies`: Vite 8 does not lower the 2023-11 decorators, and the first decorated class a test imported failed.
- `stone.config.mjs` keeps `ws` out of the server bundle. Inside it, `ws` is evaluated after the entry has started the adapter, and the server died at boot with `WebSocketServer is not a constructor`.
- `npm run typecheck` is clean; before, the starter did not type-check.

Two framework bugs of 0.8.20 are worked around in the starter, each marked where it lives and in the README: `@stone-js/router` and `@stone-js/realtime` read the socket event with `event.get('metadata')`, so no gateway method is ever called (`app/compat.ts`, PR #307), and the first socket of a freshly started server is not registered (a throwaway first connection, PR #344). Remove them when a release with those fixes is installed.

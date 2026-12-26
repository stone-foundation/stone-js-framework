---
"@stone-js/realtime": patch
---

fix(realtime): the client's connect() rejects when it cannot connect, and the client reconnects

`RealtimeClient` waited for the socket to open and for nothing else: a refused connection, an unreachable host or a socket that closed before opening left `connect()` pending forever, and `broadcast`, `subscribe` and the other calls that connect first waited with it. A connection that was open and then dropped was never noticed (`connected` stayed true), never reopened, and the channels the client listened to were never asked for again, so an application that lost its server once stayed deaf until it was reloaded.

`connect()` now rejects with a `RealtimeError` that names the endpoint and says what the socket reported. The failed attempt is not kept: the next call tries again. With the new `reconnect` option, on by default, a failed attempt or a dropped connection is retried with an exponential backoff that is capped and jittered (500 ms doubling up to 30 s, each wait shortened by up to half of itself; `initialDelay`, `maxDelay`, `factor`, `jitter` and `maxAttempts` tune it, `false` turns it off), the channels the client listens to are asked for again each time it is back, and `connected` is true only while the socket is open. `close()` stops it: no socket and no timer is left. The retry timer does not keep a Node process alive. A missing WebSocket implementation, or an endpoint the WebSocket constructor refuses, is a mistake and not a flaky network: it fails at once and is not retried. `stone.realtime.reconnect` carries the setting to the client the container builds.

The state is the client's own (a socket, the channels it listens to, a timer); nothing is kept between events by the framework.

---
"@stone-js/realtime": patch
---

fix(realtime): a message published through Redis reaches the sockets of every node, once

The Redis broadcaster published and nothing more. The only thing that ever subscribed to Redis was a listener registered with `on()`, and the sockets a WebSocket adapter registers are not listeners: they are members of a channel in the connection store. So a message published by one process reached no socket, on any node, the publisher's own included. With two nodes behind one Redis, and a client on each, a broadcast reached neither.

A node now joins the fan-out when it first has something to deliver to (a connection added to its store, or a listener), subscribes once to everything under its `prefix` on a dedicated connection, and hands each message it receives to its listeners and to the sockets that are members of the channel. `broadcast` publishes and does nothing else locally, so a socket of the publishing node is sent the message once, from Redis, like every other. Messages are handed over in the order they arrived, and a socket that cannot be written to does not stop the others. A node that only publishes opens one connection and subscribes to nothing. Delivery stays at-most-once, as Redis pub/sub is.

The Redis connections now belong to the connection name instead of the broadcaster. The container is rebuilt for every event, and the broadcaster with it, and each rebuilt one opened a publisher connection (and a subscriber, if it listened) that nothing closed: on 0.8.20, five events left five connections open to Redis, and a listener registered during one event was gone for the next. One publisher and one subscriber are opened per name and shared. `await broadcaster.close()` ends them (a client the application passed as `client` is left open), for a graceful shutdown or a test.

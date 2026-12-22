---
"@stone-js/node-ws-adapter": patch
---

fix(node-ws-adapter): the first socket of a server is registered, so it joins channels and receives broadcasts

A socket registers itself in the realtime connection store the moment it connects. That store comes from the kernel's service providers, and the adapter only initialized the kernel when it handled an event, which for the first socket of a server was its own connect, one step after it had tried to register. The store did not exist yet, so the first socket was silently never added. It could subscribe to a channel and still not be counted among its members, and a broadcast to that channel never reached it, while every socket that connected after it was registered and reached normally. With two real clients, the first to subscribe left the channel with 0 members, and the second made it 1.

`run()` now initializes the application once, after the `onStart` hooks and before the server is created, so the store is there before anyone can connect. The first socket behaves like every other one. Nothing of that initialization is kept between events: each event still gets its own kernel and container, and what outlives them is the connection store, which is the driver's.

Two consequences. A server whose application cannot initialize, for example one configured with an unknown realtime driver, now fails when it starts instead of on its first socket. And a kernel `onInit` hook now also runs once at start, in addition to once per event.

The `url` option is now declared on `@NodeWs({ url })` and on the adapter configuration (optional, additive). The adapter has always read it, and the documentation has always shown it, but the type rejected it, so the documented example did not compile.

---
"@stone-js/realtime": patch
"@stone-js/node-ws-adapter": patch
---

fix(realtime): the options that name a URL say which URL it is

`@Realtime({ driver: 'redis', url: 'redis://...' })` looks like it points the Redis driver at a server, and it is the example the README, the JSDoc and the documentation gave. It does not: `url` on `@Realtime` is the endpoint the browser client connects to, it is kept out of the connection's options, and Redis was left on its default address (localhost, which is why the example seemed to work). `clientUrl` is now the name of that option, on `@Realtime` and in `stone.realtime`, with the JSDoc saying that it is not the address of Redis and where that goes (`options`, `client`, or `url` on a connection of `stone.realtime.connections`). `url` still works, with the same meaning, and is deprecated; `clientUrl` wins when both are set. Nothing is removed and nothing behaves differently.

On the Node WebSocket adapter, `url` is documented for what it does (only its host name and port are used: the scheme and the path are ignored), and `server`, which has always been forwarded to the `ws` server (`path`, `maxPayload`, `perMessageDeflate`...), is now declared on `@NodeWs({ server })` and on the adapter configuration, so a path restriction can be written without a cast.

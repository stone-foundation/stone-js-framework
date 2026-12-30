---
"@stone-js/router": patch
"@stone-js/realtime": patch
---

fix(router): a raw event reaches its handler, the key is read from the event's metadata

Key routing, the light router behind `@KeyRouting()`, `@stone-js/event-bus` and the realtime gateways, takes its routing key from the raw platform event that an adapter keeps as the incoming event's metadata: `detail-type` for EventBridge, and for the WebSocket adapters. The default extractor read it with `event.get('metadata')`. But `get(key)` reads a path **inside** the metadata, so that was `metadata.metadata`, a property no adapter sets. The extractor found no key, and a raw event never reached its handler: the handler was called zero times and the platform answered an empty `{}`.

The same slip was in `connectionOf(event)` of `@stone-js/realtime`: `event.get('metadata')?.connection` read `metadata.metadata.connection`, so a gateway method could not reach the connection that sent the frame.

The default extractor now reads `event.metadata`, the raw event itself, and `connectionOf` reads `event.metadata.connection`. A raw event whose adapter stores its discriminant in the metadata (`detail-type`) is routed to the handler registered for it, with its `detail` as the payload, and a gateway method gets its connection.

If you wrote your own `extractor` for `@KeyRouting()` or `@BusListener()` on the model of the documentation, check it: an extractor that reads `event.get('metadata', {})` gets an empty object, and should read `event.metadata`.

Five tests of the key-routing handler passed only because they built a fake event whose `get('metadata')` answered the raw event, which no real event does. They now use a real incoming event, as does the `connectionOf` test, and a new one drives a gateway method through the real key-router to its connection.

---
"@stone-js/router": patch
---

fix(router): the default key extractor read the routing key where no real event keeps it

`@KeyRouting()` and everything built on it (`@BusListener`, realtime gateways) took the routing key with `event.get('metadata')`. `get(key)` looks for a field named `key` INSIDE the metadata, so that asked for `metadata.metadata`, found nothing, and an event as an adapter builds it (the raw cloud or socket event is its metadata) failed with `KeyRoutingError: No routing key found on the incoming event`. The unit tests passed because they used a stand-in event whose `get('metadata')` answered with the metadata. The extractor now reads `event.metadata`, and the tests use real `IncomingEvent` instances.

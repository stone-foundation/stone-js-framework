---
"@stone-js/notifications": patch
---

fix(notifications): a notice reaches its event, the delivery job runs, and the in-app channel finds realtime

Three things this module declares were resolved by another module, and none of them could be built. Each one failed on the first event of a real application.

- **`@Notice({ on })` never received its event.** The notice was subscribed with an anonymous factory pushed on `stone.keyRouting.handlers`, an array for classes carrying `@OnKey` methods. The key router builds each entry with `container.make(module)`, and nothing had bound the factory, so the first event failed with `Failed to resolve a binding with a key of [Function: module]`. The subscription is now a class per notice, declared as a service (alias `noticeSubscription:<name>`) and routed from `stone.keyRouting.definitions`, the shape the router resolves. It also works whichever of the key router and the notifications is registered first.
- **The delivery job could not run.** With `@stone-js/queue` enabled, the first event failed with `Failed to resolve a binding with a key of [Function: DeliverNotification]`: the queue builds its handlers when its provider registers, and the class was never bound. Binding the class was not enough, because its constructor asks for `notifier`, which this module's provider bound after the queue's provider had already asked when the blueprints were listed in that order. The blueprint now declares the job (aliased by its job name) and the notifier (`notifier`) on `stone.services`, which are bound before any provider runs. The provider no longer binds the notifier itself.
- **The `in-app` channel never found the broadcaster.** It looked for a service named `broadcaster`, and `@stone-js/realtime` binds its default broadcaster as `realtime`, so the channel answered `The in-app channel needs a realtime broadcaster` with realtime enabled. It now reads `realtime`.

An application that uses `@Notice` with `on`, delivers notifications through `@stone-js/queue`, or uses the `in-app` channel should update. A notice that names an event still needs the key router enabled (`@KeyRouting()`, or `@BusListener()` from `@stone-js/event-bus`) for the event to reach it.

The new tests boot real applications with `createTestApp` (the kernel, the key router, the queue, realtime and this module), publish an event, run a worker and read what a recorded channel and an open tab received. The existing tests of this package built their handlers by hand, which is why none of this was seen. The package now has `@stone-js/testing` as a development dependency.

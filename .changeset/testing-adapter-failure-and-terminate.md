---
"@stone-js/testing": patch
---

fix(testing): `send()` answers a failure that precedes the event handler, and the kernel's `onTerminate` hook runs

The in-memory test adapter overrode `buildRawResponse` to return `context.outgoingResponse`, and that override dropped two things the base adapter does there.

First, the response. When a failure came before the event handler ran (a provider whose `boot()` throws, a hook that fails), the platform's adapter error handler answered by filling the raw response builder, as it does in production. The test adapter never read it: `outgoingResponse` was not set, so `client.send()` resolved `undefined`, and an assertion on `response.statusCode` died with a `TypeError` that named nothing of the real cause. `send()` now resolves an `OutgoingResponse` built from what the error handler chose (its `statusCode`, `statusMessage`, `content`). Platform-only options such as raw headers are not part of an `OutgoingResponse` and stay out. The type of `send()` always promised a response; it now delivers one.

Second, `onTerminate`. The base adapter raises the kernel's `onTerminate` hook from `buildRawResponse` (log flush, connection close). The override never did, so a suite never ran a hook that releases a resource at the end of each event. It now runs once per `send()`, after the response is built, whether the event succeeded or failed, as it does in production.

A suite whose `onTerminate` hook releases a resource shared between tests will now run it on every `send()`. A hook that had never run may reveal a bug of its own.

When no adapter error handler exists for the platform, `send()` still rejects with the adapter's own "error handler is not provided" error. That message, and the loss of the original error behind it, belong to `@stone-js/core` and are not changed here.

---
"@stone-js/aws-apigw-ws-adapter": patch
---

fix(aws-apigw-ws-adapter): the first event a Lambda container handles is recorded, and a broadcast reaches the endpoint of the event that made it

The adapter wrote to the realtime connection store before it had initialized the application, and the store comes from the realtime manager that the application's service providers publish when the kernel initializes. A Lambda container that has just started has no manager until then, so the write was skipped without any signal. Whatever event a container handled first was lost: a `$connect` left no row in the connection table, a subscription was never filed (the client never received a broadcast on that channel), a cancelled subscription stayed, and a `$disconnect` left the connection and its channels behind for good. Events are spread over whichever containers are free, so this happened whenever a function scaled out or woke up after being idle, and never on a container that was already warm, which made it intermittent.

The same ordering broke broadcasts. Every event builds a new kernel, and so a new realtime manager and a new broadcaster, but the adapter pointed the broadcaster at the event's management endpoint before that, on the one left by the previous event (or on none). A gateway that broadcast during an event found a broadcaster with no endpoint, and got `No management endpoint set`, which the adapter logged and acknowledged.

Each invocation now initializes the application first, once, then updates the store, sets the endpoint on the broadcaster that initialization published, and runs every event of the invocation through that same kernel. A frame that carries a channel and an event used to initialize the application twice, once per key it reaches the gateway under; it now initializes it once. The adapter no longer remembers a store between invocations: it reads the one the current invocation's manager holds.

One behavior changes for an application that cannot initialize (an unknown realtime driver, a provider that throws): the invocation now fails with that error, so API Gateway refuses the `$connect` and the function's error metrics count it. It used to log the error and acknowledge the event with a 200, having done nothing with it.

The protected `dispatch` and `handleMessage` methods take an optional trailing parameter, the kernel initialized for the invocation. Called without it, `dispatch` initializes one for the event alone, as it always did.

---
"@stone-js/http-core": patch
---

fix(http-core): the default HTTP error handler leaves a non-HTTP event to its adapter

`HttpErrorHandler` is registered as the kernel's default error handler, and that handler is one for the whole application. An application that stacks contexts over one domain (an HTTP service and a console, with `@NodeHttp()` and `@NodeConsole()`) therefore handed the errors of a console command to a handler written for HTTP events. It called `event.preferredType(...)` on an event that has none and failed with `TypeError: event.preferredType is not a function`. The error the command had raised was gone: the adapter's error handler was asked about the `TypeError`, and the log showed two copies of it.

The handler now checks that the event is one it can answer. For any other event it throws the error it was given, unanswered and unlogged, which is exactly what the kernel does for an application with no default error handler: the error reaches the error handler of the adapter that raised the event, as it was raised. An HTTP event is handled as before.

Reproduced on the published 0.8.20 in an application with `@NodeHttp()` and `@NodeConsole()`: a command that throws `boom from the command` logged `boom from the command`, then `event.preferredType is not a function` twice. With this change it logs `boom from the command` once, the same as a console-only application. The new tests in `@stone-js/testing` boot an application that carries the real HTTP blueprint and send it an HTTP event (answered 404 as before) and events of another context (the adapter sees the error that was raised, and fails on it the same way for `NotFoundError`, which the HTTP handler knows by name).

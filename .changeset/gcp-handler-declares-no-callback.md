---
"@stone-js/gcp-cloud-functions-adapter": patch
---

fix(gcp-cloud-functions-adapter): the handler `run()` returns is no longer taken for a callback-style function

The handler `run()` returns declared two parameters, `(rawEvent, executionContext)`. The Functions Framework reads the number of declared parameters to decide how it waits for a function: a function registered with `functions.cloudEvent(...)` that declares more than one is a callback-style function. The framework then passes it a callback as the second argument and sends the HTTP response only when that callback is called, which Stone never does. So `functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())`, the line the README teaches, ran the handler and then never answered: the platform saw an invocation that did not end, and retried it or timed out, on every event.

The handler now declares one parameter, the event, and reads the optional second argument (the context a 1st-gen background function `(data, context)` receives) from the rest of its arguments. It is taken for a promise-style function and answers, and it still hands the application the invocation context when the platform passes one. Nothing changes for the user: the registration line is the same, and the exported types are unchanged.

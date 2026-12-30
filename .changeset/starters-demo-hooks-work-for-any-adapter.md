---
"@stone-js/starters": patch
---

fix(starters): the demo hooks of the full-service starters work for a console command too

`full-service-declarative` and `full-service-imperative` declare two adapters, HTTP and console, and a demo hook runs for the events of both. Three of them (`onPreparingResponse`, `onResponsePrepared`, `onEventHandled`) read `response.headers` and `event.headers`, which only an HTTP message has. After every command (`list-users`, `list-sessions`) the table was printed, then the hook threw `TypeError: Cannot read properties of undefined (reading 'keys')`, the kernel sent that error to its error handler, which failed in turn with `event.preferredType is not a function`, and the answer to the event was `undefined`.

The hooks now take the header names through one helper, `headerNames` (new, in `app/helpers/headers.ts`): the names of an HTTP request or response as before, and an empty list for a message that has no headers. They are typed on the agnostic `IncomingEvent` and `OutgoingResponse`, since that is what they receive. The hooks that did not read HTTP fields were already fine for any adapter, and no other starter declares a console adapter.

Each suite gains one test: a command run through `createTestApp({ platform: 'node_console' })` leaves no error in the log, the kernel answers it with exit code 0, and the hooks still run for it. It failed on the old code (`TypeError` in the log, answer `undefined`).

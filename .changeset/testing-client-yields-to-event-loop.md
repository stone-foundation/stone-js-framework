---
"@stone-js/testing": patch
---

fix(testing): the test client gives the event loop a turn on every `send()`

`TestClient.send()` dispatches through a chain of promises with no macrotask boundary. A long run of `await app.send(...)` therefore never returned to the event loop: 3 000 sends ran in about 77 ms without a single 5 ms timer firing (15 were due), and a timer due in a millisecond waited for the whole loop to end. A test worker that cannot answer its parent's pings in time can be killed by its runner as unresponsive, with no message that points at the client.

Each `send()` now waits one `setImmediate` before it dispatches, so timers, I/O and worker messages get their turn. It uses the `setImmediate` of `node:timers` and not the global one: a suite under `vi.useFakeTimers()` has the global replaced, and a client waiting on a fake clock would never resolve. The turn costs about 15 to 20 microseconds per `send()` (3 000 sends took 81 to 100 ms before and 138 to 147 ms after, on a loaded laptop).

A suite that sends thousands of events in one loop stays responsive. Nothing else changes: the response is the same object the handlers produced, with the same readers.

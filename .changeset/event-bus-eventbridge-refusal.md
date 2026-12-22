---
"@stone-js/event-bus": patch
---

fix(event-bus): emit rejects when EventBridge refuses the event, and every target is attempted

`PutEvents` answers HTTP 200 even when it refuses an entry (throttling, a malformed entry): the refusal is in the response body, in `FailedEntryCount` and in `Entries[i].ErrorCode`. The EventBridge driver discarded that response, so `emit()` resolved for an event that had never been published, and nothing in the application could tell.

`emit()` now rejects with an `EventBusError` when `FailedEntryCount` is above zero. Its `code` is the entry's `ErrorCode`, and its `metadata` carries `ErrorCode`, `ErrorMessage` and the response `Entries`. A reply that is empty or missing is still read as a success.

A rejection must not silence the other targets, so `EventBusManager.emit()` now attempts every target, in order, and reports the failures once all have been tried: the target's own error when one failed, an `AggregateError` with one error per failed target when several did. This is the contract the application `EventEmitter` already has for its listeners. Before, a target that threw (any driver, including `local`) stopped the targets after it.

The EventBridge client is also built once per connection instead of once per `emit()`, when none is injected.

An application that emits to EventBridge should now handle the rejection of `emit()`, and one that emits to several targets can rely on all of them being tried.

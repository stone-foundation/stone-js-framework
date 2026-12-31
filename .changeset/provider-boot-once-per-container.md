---
"@stone-js/core": patch
---

fix(core): a provider is booted once per container, not once per event

A provider has two steps: `register()` and `boot()`. The kernel deduplicated `register()` by provider instance (`Kernel.registerProviders`) and left `boot()` to run on every event (`Kernel.onHandlingEvent` calls `bootProviders`). Where each event has its own container (Node HTTP, FaaS) the two are the same thing. A browser application builds one container for the whole visit and handles one event per navigation, through the same kernel, so `register()` ran once and `boot()` ran on every click: a measured run of four navigations gave `register` 1, `boot` 4.

Besides the provider an application writes, the core provider is booted too: it attaches the application's `stone.listeners` to the event emitter in `boot()`. A browser application therefore added one more subscription for each of its listeners at every navigation, and after three navigations a single `emit` ran each listener three times.

The kernel now boots a provider once per kernel, which is once per container. A provider whose `boot()` throws is booted again on the next event, until it succeeds. An event that arrives while a provider is still booting waits for that same `boot()` instead of starting another. The documentation of `boot` on `IServiceProvider` now says so.

Behaviour change, for a browser (or React Native) application only: `boot()` is no longer called on every navigation. An application that counted on a `boot()` per navigation should use the `onHandlingEvent` hook, and one that wants something once per start should use `onStart`. Nothing changes on Node HTTP, on the FaaS adapters or in tests that build one container per event: each event has its own container, so each event boots its providers, as before (measured on the Node HTTP, AWS Lambda HTTP and AWS Lambda adapters, 4 events each: `boot` 4, `register` 4, before and after).

The new tests use a real kernel and container: one provider booted once across several events, in the class and factory forms, a failed `boot()` retried and then booted once, a second event waiting for a `boot()` in flight, one container per event still booting each time, and the real core provider attaching a listener once.

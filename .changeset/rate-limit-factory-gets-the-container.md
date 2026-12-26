---
"@stone-js/rate-limit": patch
---

fix(rate-limit): a limiter factory receives the container it is built in

A limiter declared with a `factory` was called with its own configuration and nothing else. A limiter that counts in a store the application owns (a table, a client the application already built) needs that store, and the application's services live in the container. The only way to reach the container from a factory was to register the limiter by hand from a provider, which is the workaround this module itself says does not survive: the container is rebuilt for every event.

The factory is now called as `factory(config, container)`. The container is the one of the event the limiter is built in, so `container.make('table')` reads the service the application registered. The change is additive: a factory written as `() => ...` or `(config) => ...` keeps working untouched, and the built-in `memory` and `redis` drivers are called the same way and ignore it. The exported `RateLimiterFactory` type declares the second parameter. The README example shows it, and a test runs that example through a real kernel.

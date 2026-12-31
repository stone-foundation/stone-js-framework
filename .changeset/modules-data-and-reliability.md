---
"@stone-js/cache": patch
"@stone-js/queue": patch
"@stone-js/realtime": patch
"@stone-js/cloud-file": patch
"@stone-js/rate-limit": patch
"@stone-js/telemetry": patch
"@stone-js/notifications": patch
"@stone-js/i18n": patch
"@stone-js/event-bus": patch
---

fix(cache,queue,realtime,cloud-file,rate-limit,telemetry,notifications,i18n,event-bus): data and reliability defects of the 0.9 modules

**cache.** The default key of `@Cacheable` and `@CacheEvict` was `<scope>:<8 hex digits>`, a 32-bit FNV-1a hash of the arguments, so two different calls collided after about 77 000 distinct arguments and one served the other's value (`['f2kb8x26772']` and `['qylqasx40356']` both gave `4fa115ba`). The key is now `<scope>:<first 32 hex digits of a SHA-256>` of a canonical text of the arguments (strings, `undefined`, `null`, `NaN`, `-0`, bigint, `Date`, `Map`, `Set`, typed arrays, class instances and cycles are all told apart; the digest is computed in plain JavaScript, so the browser bundle gains no `node:crypto`). The exported `hash()` is unchanged and documented as not collision-resistant. **Every default-keyed entry written by an earlier version is no longer found: the cache is cold once after upgrading.** `RedisCacheStore.clear()` with no `prefix` ran `SCAN *` and deleted the whole Redis database, sessions and queues included, and `@CacheEvict({ all: true })` did the same. The store now has a default prefix, `cache`, joined to the key with a colon like the queue and realtime stores (`cache:<key>`), and `clear()` only scans `cache:*` (or your prefix, glob characters escaped); an empty prefix means the default. **Entries an earlier version wrote to Redis without a prefix are no longer read, and `clear()` no longer removes them; delete them by hand if they matter.**

**rate-limit.** The Redis limiter's default prefix is `ratelimit:` and a custom one was concatenated as written, so `prefix: 'app'` wrote `appKEY`. A prefix that does not end with `:` now gets one (`app:KEY`). The default and every prefix already ending in `:` give the same keys as before.

**cache, queue, realtime, cloud-file.** `@Cache()`, `@Queue()`, `@Realtime()` and `@CloudFile()` with no argument threw a `TypeError` while the module loaded, although the blueprint form needs none. Every argument is now optional and no argument registers the module with its defaults (`memory`, `local` for cloud-file), exactly as the blueprint does. With an argument the behaviour is unchanged; `driver` is optional in the option types.

**queue.** The worker loop did not catch a store error: one failed `reserve()` (a Redis restart, a network blip) rejected the loop and the worker was gone for good while the process kept running. It now logs the error through the container's `logger`, waits with a doubling backoff (the idle `sleep`, capped at 30 s) and tries again; the first good pass resets it, and `stop()` also ends a wait in progress.

**telemetry.** An exporter whose `export()` returned a rejected promise raised an unhandled rejection, which ends a Node process by default, and one whose `flush()` threw made `flush()` reject. Neither happens now: telemetry never stops the process or an event over its own failure.

**notifications.** `notify()` rejected when a recipient resolver or a template threw, and answered `queued: true` when `queue.dispatch()` threw, so the caller believed a lost notification was on its way. A throwing resolver is logged and that recipient is left out; a throwing template gives a non-retryable `failed` outcome for that channel; a refused dispatch gives `queued: false` and a retryable `failed` outcome per channel (`queued: true` only when something was queued). The documented `attempts` option was ignored by the queue, which only reads `maxAttempts`; it is now honoured.

**i18n.** With no `locales` configured, any string a client sent (`?lang=xx_yy`, an `x-locale: !!!` header, a `locale` cookie) was accepted as a locale, and `Intl` then threw a `RangeError`, a 500 for every request carrying it. A candidate that is not a valid language tag is now left out like an unsupported one, the next source or the default locale is used, and one `info` line is logged.

**event-bus.** `EventBusManager.setInstance()` kept the manager of the last event in a static field of the module, in breach of the rule that nothing survives an event. Nothing in the framework read it back. The field and the write are gone; `setInstance()` and `getInstance()` stay exported so no import breaks, are marked `@deprecated`, and throw an `EventBusError` saying to inject `eventBus` instead.

**cloud-file.** A disk `root` is a confinement, but the S3, GCS and Azure drivers joined it to the path as text: `../other/secret.txt` became `tenants/acme/../other/secret.txt`, which anything that resolves the key after the store can turn into another tenant's object. A `..` segment or a NUL byte is now refused with a `CloudFileError` before the store is asked for anything. The `CloudFileDriverFactory` doc no longer claims that drivers can be added through `stone.filesystem`; that set is closed.

No public name, configuration key or documented default changes, and the API reports are unchanged.
